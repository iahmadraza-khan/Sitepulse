def calculate_scores(raw: dict) -> dict:
    page = raw["page"]
    crawl = raw["crawl_files"]
    ps = raw["pagespeed"]
    issues = []

    if page.get("error"):
        return {
            "overall": 0,
            "on_page": 0,
            "technical": 0,
            "off_page": 0,
            "geo": 0,
            "issues": [
                {
                    "id": "crawl-failed",
                    "severity": "high",
                    "target": "technical",
                    "gain": 0,
                    "title": "Unable to Crawl Target URL",
                    "desc": page["error"],
                }
            ],
        }

    on_page = 100
    title_len = page["title_length"]
    if title_len == 0:
        on_page -= 20
        issues.append({"id": "no-title", "severity": "high", "target": "on_page", "gain": 20, "title": "Missing Title Tag", "desc": "Add a descriptive 30–60 character <title> tag."})
    elif title_len < 30 or title_len > 65:
        on_page -= 8
        issues.append({"id": "title-len", "severity": "med", "target": "on_page", "gain": 8, "title": f"Suboptimal Title Length ({title_len} chars)", "desc": "Keep title tags between 30 and 60 characters for best SERP display."})

    desc_len = page["meta_description_length"]
    if desc_len == 0:
        on_page -= 15
        issues.append({"id": "no-meta", "severity": "high", "target": "on_page", "gain": 15, "title": "Missing Meta Description", "desc": "Add a 120–160 character meta description to improve click-through rate."})
    elif desc_len < 100 or desc_len > 170:
        on_page -= 6
        issues.append({"id": "meta-len", "severity": "low", "target": "on_page", "gain": 6, "title": f"Meta Description Length ({desc_len} chars)", "desc": "Aim for 120–160 characters to avoid truncation."})

    if page["h1_count"] == 0:
        on_page -= 15
        issues.append({"id": "no-h1", "severity": "high", "target": "on_page", "gain": 15, "title": "Missing H1 Heading", "desc": "Add one clear <h1> heading matching the main page topic."})
    elif page["h1_count"] > 1:
        on_page -= 8
        issues.append({"id": "multi-h1", "severity": "med", "target": "on_page", "gain": 8, "title": f"Multiple H1 Tags ({page['h1_count']})", "desc": "Use exactly one <h1> per page for clean semantic hierarchy."})

    if page["word_count"] < 300:
        on_page -= 12
        issues.append({"id": "thin-content", "severity": "med", "target": "on_page", "gain": 12, "title": f"Thin Content ({page['word_count']} words)", "desc": "Expand useful copy above 300 words to satisfy search intent."})

    if page["images_missing_alt"] > 0:
        penalty = min(15, page["images_missing_alt"] * 3)
        on_page -= penalty
        issues.append({"id": "img-alt", "severity": "med", "target": "on_page", "gain": penalty, "title": f"{page['images_missing_alt']} Images Missing Alt Text", "desc": "Add descriptive alt attributes for SEO and accessibility."})

    og = page["og_tags"]
    if not (og["og_title"] and og["og_description"] and og["og_image"]):
        on_page -= 6
        issues.append({"id": "og-tags", "severity": "low", "target": "on_page", "gain": 6, "title": "Incomplete Open Graph Tags", "desc": "Add og:title, og:description, and og:image for social sharing."})

    technical = 100
    if not page["is_https"]:
        technical -= 25
        issues.append({"id": "no-https", "severity": "high", "target": "technical", "gain": 25, "title": "Not Using HTTPS", "desc": "Install an SSL certificate and redirect HTTP traffic to HTTPS."})
    if not page["has_viewport"]:
        technical -= 15
        issues.append({"id": "no-viewport", "severity": "high", "target": "technical", "gain": 15, "title": "Missing Mobile Viewport Tag", "desc": "Add <meta name='viewport' content='width=device-width, initial-scale=1'>."})
    if page["noindex"]:
        technical -= 30
        issues.append({"id": "noindex", "severity": "high", "target": "technical", "gain": 30, "title": "Page Blocked with noindex", "desc": "Remove the noindex meta tag if this page should rank on Google."})
    if not page["canonical"]:
        technical -= 8
        issues.append({"id": "no-canonical", "severity": "med", "target": "technical", "gain": 8, "title": "Missing Canonical Tag", "desc": "Add a self-referencing <link rel='canonical'> to prevent duplicate URLs."})
    if not crawl["robots_exists"]:
        technical -= 8
        issues.append({"id": "no-robots", "severity": "med", "target": "technical", "gain": 8, "title": "Missing robots.txt", "desc": "Create /robots.txt to guide search engine and AI crawlers."})
    if not crawl["sitemap_exists"]:
        technical -= 8
        issues.append({"id": "no-sitemap", "severity": "med", "target": "technical", "gain": 8, "title": "Missing sitemap.xml", "desc": "Publish /sitemap.xml to help Google discover all key pages."})

    if ps.get("available"):
        technical = round((technical * 0.5) + (ps["performance_score"] * 0.5))
        if ps["lcp_s"] > 2.5:
            issues.append({"id": "slow-lcp", "severity": "high", "target": "technical", "gain": 12, "title": f"Slow LCP ({ps['lcp_s']} s)", "desc": "Optimize hero images and server response to bring LCP ≤ 2.5 s."})
        if ps["cls"] > 0.1:
            issues.append({"id": "high-cls", "severity": "med", "target": "technical", "gain": 8, "title": f"High Layout Shift (CLS {ps['cls']})", "desc": "Reserve explicit width/height on images and embeds to keep CLS ≤ 0.1."})

    off_page = 40
    off_page += min(30, len(page["trust_pages"]) * 10)
    off_page += min(20, len(page["social_profiles"]) * 5)
    if page["has_mailto"] or page["has_tel"]:
        off_page += 10
    if len(page["trust_pages"]) < 2:
        issues.append({"id": "trust-pages", "severity": "med", "target": "off_page", "gain": 15, "title": "Missing Trust & Policy Pages", "desc": "Link to About, Contact, Privacy Policy, and Terms pages for E-E-A-T."})
    if not page["social_profiles"]:
        issues.append({"id": "no-social", "severity": "low", "target": "off_page", "gain": 10, "title": "No Social Profile Links Detected", "desc": "Link official brand profiles (LinkedIn, GitHub, X, Instagram) to strengthen entity trust."})

    geo = 100
    blocked_ai = [b for b, blocked in crawl["blocked_bots"].items() if blocked and b != "Googlebot"]
    if blocked_ai:
        geo -= 25
        issues.append({"id": "ai-blocked", "severity": "high", "target": "geo", "gain": 25, "title": f"AI Crawlers Blocked: {', '.join(blocked_ai)}", "desc": "Allow GPTBot, ClaudeBot, and PerplexityBot in robots.txt to appear in AI answers."})
    if not crawl["llms_txt_exists"]:
        geo -= 10
        issues.append({"id": "no-llms", "severity": "low", "target": "geo", "gain": 10, "title": "Missing /llms.txt", "desc": "Add a concise Markdown /llms.txt summary file for AI agents."})
    if not page["schema_types"]:
        geo -= 25
        issues.append({"id": "no-schema", "severity": "high", "target": "geo", "gain": 25, "title": "No JSON-LD Structured Data", "desc": "Add Organization, LocalBusiness, or FAQPage schema so AI models can extract facts."})
    if page["direct_answer_blocks"] == 0:
        geo -= 12
        issues.append({"id": "no-direct-answer", "severity": "med", "target": "geo", "gain": 12, "title": "No Direct-Answer Blocks Under H2s", "desc": "Place a concise 25–60 word answer immediately after question H2 headings."})
    if page["stat_density"] < 3:
        geo -= 8
        issues.append({"id": "low-stats", "severity": "low", "target": "geo", "gain": 8, "title": "Low Factual & Numeric Density", "desc": "Include concrete figures, percentages, or pricing tables to boost AI citation rate."})

    on_page = max(0, min(100, on_page))
    technical = max(0, min(100, technical))
    off_page = max(0, min(100, off_page))
    geo = max(0, min(100, geo))
    overall = round((on_page * 0.30) + (technical * 0.35) + (off_page * 0.15) + (geo * 0.20))

    severity_rank = {"high": 0, "med": 1, "low": 2}
    issues.sort(key=lambda x: (severity_rank.get(x["severity"], 3), -x["gain"]))

    return {
        "overall": overall,
        "on_page": on_page,
        "technical": technical,
        "off_page": off_page,
        "geo": geo,
        "issues": issues,
    }