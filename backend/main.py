import ipaddress
import json
import os
import socket
import sqlite3
import time
from urllib.parse import urlparse

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.auditor import run_full_audit
from backend.scoring import calculate_scores

load_dotenv()

DB_PATH = "/tmp/sitepulse_cache.db" if os.environ.get("VERCEL") else "sitepulse_cache.db"
CACHE_TTL_SECONDS = 86400


def init_db():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS audits (
                url TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                created_at INTEGER NOT NULL
            )
            """
        )


def get_cached_audit(url: str):
    now = int(time.time())
    with sqlite3.connect(DB_PATH) as conn:
        row = conn.execute(
            "SELECT payload, created_at FROM audits WHERE url = ?", (url,)
        ).fetchone()
    if row and (now - row[1]) < CACHE_TTL_SECONDS:
        return json.loads(row[0])
    return None


def save_audit(url: str, payload: dict):
    now = int(time.time())
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            "REPLACE INTO audits (url, payload, created_at) VALUES (?, ?, ?)",
            (url, json.dumps(payload), now),
        )


def normalize_and_validate_url(raw_url: str) -> str:
    cleaned = raw_url.strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="URL cannot be empty.")
    if not cleaned.startswith(("http://", "https://")):
        cleaned = "https://" + cleaned
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="Invalid URL format.")
    hostname = parsed.hostname.lower()
    if hostname in ("localhost", "127.0.0.1", "0.0.0.0"):
        raise HTTPException(status_code=400, detail="Localhost URLs are not allowed.")
    try:
        ip = socket.gethostbyname(hostname)
        ip_obj = ipaddress.ip_address(ip)
        if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local:
            raise HTTPException(status_code=400, detail="Private or internal IP addresses are blocked.")
    except socket.gaierror:
        raise HTTPException(status_code=400, detail="Could not resolve domain name.")
    return f"{parsed.scheme}://{parsed.netloc}{parsed.path or '/'}"


init_db()

app = FastAPI(title="SitePulse API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AuditRequest(BaseModel):
    url: str


@app.get("/health")
async def health():
    return {"status": "ok", "service": "SitePulse API"}


@app.post("/api/audit")
async def audit_website(req: AuditRequest):
    normalized = normalize_and_validate_url(req.url)
    cached = get_cached_audit(normalized)
    if cached:
        cached["cached"] = True
        return cached

    raw = await run_full_audit(normalized)
    scores = calculate_scores(raw)
    result = {
        "url": normalized,
        "cached": False,
        "timestamp": int(time.time()),
        "scores": scores,
        "details": raw,
    }
    if not raw["page"].get("error"):
        save_audit(normalized, result)
    return result


@app.get("/api/history")
async def get_history():
    with sqlite3.connect(DB_PATH) as conn:
        rows = conn.execute(
            "SELECT url, payload, created_at FROM audits ORDER BY created_at DESC LIMIT 20"
        ).fetchall()
    history = []
    for url, payload, created_at in rows:
        data = json.loads(payload)
        s = data.get("scores", {})
        history.append(
            {
                "url": url,
                "overall": s.get("overall", 0),
                "on_page": s.get("on_page", 0),
                "technical": s.get("technical", 0),
                "off_page": s.get("off_page", 0),
                "geo": s.get("geo", 0),
                "timestamp": created_at,
            }
        )
    return {"history": history}


from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"


@app.get("/")
def serve_frontend():
    return FileResponse(FRONTEND_DIR / "index.html")


app.mount("/", StaticFiles(directory=str(FRONTEND_DIR)), name="frontend")
