# SitePulse — Live SEO & AI-Citation (GEO) Auditor

SitePulse is a zero-login, real-time web auditing tool that evaluates any public website for traditional **SEO** and modern **AI-Citation (GEO)** readiness.

**Live Demo:** https://sitepulse-kohl.vercel.app/

## Features
- **No Login, No Paywalls:** Run instant live audits straight from the browser.
- **4-Pillar Weighted Scoring:**
  - **Technical SEO (35%):** HTTPS, TTFB, mobile viewport, canonical tag, `robots.txt`, and `sitemap.xml` detection.
  - **On-Page SEO (30%):** Title & meta description length, H1 hierarchy, word count, image alt text, and Open Graph tags.
  - **AI / GEO Readiness (20%):** `/llms.txt` check, JSON-LD schema types, question H2s, direct-answer blocks, and AI crawler permissions (`GPTBot`, `ClaudeBot`, `PerplexityBot`).
  - **Off-Page & Trust (15%):** Internal/external links, E-E-A-T trust pages (`About`, `Contact`, `Privacy`, `Terms`), and social profiles.
- **Interactive Dashboard:** Score cards, Chart.js pillar bar chart, severity donut chart, and searchable defect table.
- **One-Click Exports:** Download a full print-ready **HTML / PDF** report, **CSV** defect list, or raw **JSON** data.
- **Fast Caching:** Uses a temporary 24-hour SQLite cache in `/tmp/sitepulse_cache.db` for repeat audits.

## Tech Stack
- **Backend:** Python, FastAPI, `httpx` (async), BeautifulSoup4 (`lxml`), SQLite (`/tmp/` cache)
- **Frontend:** HTML5, CSS3 (responsive across mobile, tablet, laptop, and widescreen), Vanilla JavaScript, Chart.js, Lucide Icons
- **Deployment:** Vercel Serverless (auto-deployed from GitHub)

## Project Structure
```text
sitepulse/
├── backend/
│   ├── auditor.py      # Async scraping, robots.txt/sitemap/llms.txt checks
│   └── main.py         # FastAPI endpoints (/api/audit, /health) & caching
└── frontend/
    ├── index.html      # Responsive dashboard & export dropdown
    ├── style.css       # Emerald theme & mobile/tablet/desktop breakpoints
    └── app.js          # API calls, Chart.js visualizations & report exports
