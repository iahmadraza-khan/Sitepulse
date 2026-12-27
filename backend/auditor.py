import asyncio
import json
import os
import re
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; SitePulseBot/1.0; +https://sitepulse-virid.vercel.app)"
}

AI_BOTS = ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "Googlebot"]
TRUST_KEYWORDS = ["about", "contact", "privacy", "terms", "policy"]
SOCIAL_DOMAINS = ["linkedin.com", "github.com", "twitter.com", "x.com", "instagram.com", "youtube.com", "facebook.com"]


def get_base_url(url: str) -> str:
    parsed = urlparse(url)
    return f"{parsed.scheme}://{parsed.netloc}"


def check_robots_blocks(robots_text: str) -> dict:
    blocks = {bot: False for bot in AI_BOTS}
    current_agents = []
    for raw_line in robots_text.splitlines():
        line = raw_line.split("#", 1)[0].strip()
        if not line:
            continue
        lower = line.lower()
        if lower.startswith("user-agent:"):
            agent = line.split(":", 1)[1].strip()
            current_agents = [agent]
        elif lower.startswith("disallow:"):
            path = line.split(":", 1)[1].strip()
            if path == "/":
                for bot in AI_BOTS:
                    if "*" in current_agents or any(a.lower() == bot.lower() for a in current_agents):
                        blocks[bot] = True
    return blocks


async def fetch_crawl_files(client: httpx.AsyncClient, base_url: str) -> dict:
    result = {
        "robots_exists": False,
        "sitemap_exists": False,
        "llms_txt_exists": False,
        "blocked_bots": {bot: False for bot in AI_BOTS},
    }

    async def safe_get(path: str):
        try:
            res = await client.get(
                urljoin(base_url, path),
                headers=HEADERS,
                follow_redirects=True,
                timeout=8.0,
            )
            if res.status_code == 200 and res.text.strip():
                return res.text
        except Exception:
            pass
        return None

    robots_txt, sitemap_xml, llms_txt = await asyncio.gather(
        safe_get("/robots.txt"),
        safe_get("/sitemap.xml"),
        safe_get("/llms.txt"),
    )

    if robots_txt:
        result["robots_exists"] = True
        result["blocked_bots"] = check_robots_blocks(robots_txt)
        for line in robots_txt.splitlines():
            if line.lower().startswith("sitemap:"):
                result["sitemap_exists"] = True
                break

    if sitemap_xml:
        result["sitemap_exists"] = True

    if llms_txt:
        result["llms_txt_exists"] = True

    return result


async def fetch_page_and_parse(client: httpx.AsyncClient, url: str) -> dict:
    parsed_url = urlparse(url)
    host = parsed_url.netloc.lower().replace("www.", "")

    try:
        response = await client.get(url, follow_redirects=True, timeout=12.0)
    except Exception as exc:
        return {"error": f"Failed to fetch page: {exc}", "status_code": 0}

    ttfb_ms = round(response.elapsed.total_seconds() * 1000)
    final_url = str(response.url)
    is_https = urlparse(final_url).scheme == "https"
    soup = BeautifulSoup(response.text, "lxml")

    title_tag = soup.find("title")
    title = title_tag.get_text(strip=True) if title_tag else ""

    meta_desc_tag = soup.find("meta", attrs={"name": re.compile("^description$", re.I)})
    meta_desc = meta_desc_tag.get("content", "").strip() if meta_desc_tag else ""

    viewport_tag = soup.find("meta", attrs={"name": re.compile("^viewport$", re.I)})
    has_viewport = viewport_tag is not None

    robots_meta = soup.find("meta", attrs={"name": re.compile("^robots$", re.I)})
    noindex = False
    if robots_meta:
        noindex = "noindex" in robots_meta.get("content", "").lower()

    canonical_tag = soup.find("link", attrs={"rel": lambda v: v and "canonical" in v})
    canonical = canonical_tag.get("href", "").strip() if canonical_tag else ""

    og_title = soup.find("meta", attrs={"property": "og:title"}) is not None
    og_desc = soup.find("meta", attrs={"property": "og:description"}) is not None
    og_image = soup.find("meta", attrs={"property": "og:image"}) is not None
    twitter_card = soup.find("meta", attrs={"name": "twitter:card"}) is not None

    h1_tags = [h.get_text(strip=True) for h in soup.find_all("h1")]
    h2_tags = soup.find_all("h2")
    h3_tags = soup.find_all("h3")

    question_h2s = 0
    direct_answer_blocks = 0
    for h2 in h2_tags:
        text = h2.get_text(strip=True).lower()
        if text.endswith("?") or re.match(r"^(what|how|why|when|where|best|cost|does|can|is)\b", text):
            question_h2s += 1
            nxt = h2.find_next_sibling("p")
            if nxt:
                words = len(nxt.get_text(strip=True).split())
                if 20 <= words <= 80:
                    direct_answer_blocks += 1

    body = soup.find("body")
    body_text = body.get_text(" ", strip=True) if body else ""
    word_count = len(body_text.split())
    stat_density = len(re.findall(r"\b\d+(?:[.,]\d+)?%|\$\d+|\d+\+\b", body_text))
    lists_count = len(soup.find_all(["ul", "ol"]))
    tables_count = len(soup.find_all("table"))

    images = soup.find_all("img")
    images_total = len(images)
    images_missing_alt = sum(1 for img in images if not img.get("alt", "").strip())
    images_lazy = sum(1 for img in images if img.get("loading", "").lower() == "lazy")

    internal_links = 0
    external_links = 0
    empty_anchors = 0
    trust_pages = set()
    social_profiles = set()
    has_mailto = False
    has_tel = False

    for a in soup.find_all("a", href=True):
        href = a.get("href", "").strip()
        text = a.get_text(strip=True)
        if not href or href == "#":
            empty_anchors += 1
            continue
        if href.startswith("mailto:"):
            has_mailto = True
            continue
        if href.startswith("tel:"):
            has_tel = True
            continue
        full_href = urljoin(final_url, href)
        href_host = urlparse(full_href).netloc.lower().replace("www.", "")
        href_lower = full_href.lower()

        if href_host == host:
            internal_links += 1
            for kw in TRUST_KEYWORDS:
                if kw in href_lower or kw in text.lower():
                    trust_pages.add(kw)
        elif href_host:
            external_links += 1
            for sd in SOCIAL_DOMAINS:
                if sd in href_host:
                    social_profiles.add(sd)

    schema_types = []
    for script in soup.find_all("script", attrs={"type": "application/ld+json"}):
        raw_json = script.string or script.get_text()
        if not raw_json:
            continue
        try:
            parsed_json = json.loads(raw_json)
            items = parsed_json if isinstance(parsed_json, list) else [parsed_json]
            for item in items:
                if isinstance(item, dict):
                    if "@type" in item:
                        t = item["@type"]
                        schema_types.extend(t if isinstance(t, list) else [t])
                    if "@graph" in item and isinstance(item["@graph"], list):
                        for node in item["@graph"]:
                            if isinstance(node, dict) and "@type" in node:
                                nt = node["@type"]
                                schema_types.extend(nt if isinstance(nt, list) else [nt])
        except Exception:
            continue

    return {
        "error": None,
        "status_code": response.status_code,
        "final_url": final_url,
        "is_https": is_https,
        "ttfb_ms": ttfb_ms,
        "title": title,
        "title_length": len(title),
        "meta_description": meta_desc,
        "meta_description_length": len(meta_desc),
        "has_viewport": has_viewport,
        "noindex": noindex,
        "canonical": canonical,
        "og_tags": {
            "og_title": og_title,
            "og_description": og_desc,
            "og_image": og_image,
            "twitter_card": twitter_card,
        },
        "h1_count": len(h1_tags),
        "h1_text": h1_tags[0] if h1_tags else "",
        "h2_count": len(h2_tags),
        "h3_count": len(h3_tags),
        "word_count": word_count,
        "lists_count": lists_count,
        "tables_count": tables_count,
        "stat_density": stat_density,
        "question_h2s": question_h2s,
        "direct_answer_blocks": direct_answer_blocks,
        "images_total": images_total,
        "images_missing_alt": images_missing_alt,
        "images_lazy": images_lazy,
        "internal_links": internal_links,
        "external_links": external_links,
        "empty_anchors": empty_anchors,
        "trust_pages": sorted(trust_pages),
        "social_profiles": sorted(social_profiles),
        "has_mailto": has_mailto,
        "has_tel": has_tel,
        "schema_types": sorted(set(schema_types)),
    }


async def fetch_pagespeed(client: httpx.AsyncClient, url: str) -> dict:
    api_key = os.getenv("PAGESPEED_API_KEY", "").strip()
    if not api_key or api_key == "PASTE_YOUR_REAL_KEY_HERE":
        return {"available": False, "reason": "PAGESPEED_API_KEY not configured"}

    endpoint = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed"
    params = {
        "url": url,
        "key": api_key,
        "category": ["performance", "seo", "accessibility", "best-practices"],
        "strategy": "mobile",
    }

    try:
        res = await client.get(endpoint, params=params, timeout=20.0)
        if res.status_code != 200:
            return {"available": False, "reason": f"PageSpeed API returned {res.status_code}"}
        data = res.json()
        lr = data.get("lighthouseResult", {})
        cats = lr.get("categories", {})
        audits = lr.get("audits", {})

        return {
            "available": True,
            "performance_score": round((cats.get("performance", {}).get("score") or 0) * 100),
            "seo_score": round((cats.get("seo", {}).get("score") or 0) * 100),
            "accessibility_score": round((cats.get("accessibility", {}).get("score") or 0) * 100),
            "best_practices_score": round((cats.get("best-practices", {}).get("score") or 0) * 100),
            "lcp_s": round((audits.get("largest-contentful-paint", {}).get("numericValue") or 0) / 1000, 2),
            "cls": round(audits.get("cumulative-layout-shift", {}).get("numericValue") or 0, 3),
            "tbt_ms": round(audits.get("total-blocking-time", {}).get("numericValue") or 0),
            "ttfb_ms": round(audits.get("server-response-time", {}).get("numericValue") or 0),
        }
    except Exception as exc:
        return {"available": False, "reason": str(exc)}


async def run_full_audit(url: str) -> dict:
    base_url = get_base_url(url)
    async with httpx.AsyncClient(headers=HEADERS) as client:
        page_data, crawl_files, pagespeed = await asyncio.gather(
            fetch_page_and_parse(client, url),
            fetch_crawl_files(client, base_url),
            fetch_pagespeed(client, url),
        )
    return {
        "url": url,
        "page": page_data,
        "crawl_files": crawl_files,
        "pagespeed": pagespeed,
    }