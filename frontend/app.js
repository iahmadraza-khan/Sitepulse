const API_BASE = "http://127.0.0.1:8000";

const VIEW_TITLES = {
    overview: "Overview",
    issues: "All Defects",
    technical: "Technical SEO",
    on_page: "On-Page SEO",
    off_page: "Off-Page & Trust",
    geo: "AI / GEO Analysis",
};

const form = document.getElementById("audit-form");
const urlInput = document.getElementById("url-input");
const auditBtn = document.getElementById("audit-btn");
const statusBar = document.getElementById("status-bar");
const emptyState = document.getElementById("empty-state");
const workspaceEl = document.getElementById("workspace-content");
const breadcrumbEl = document.getElementById("breadcrumb-current");
const topbarDomain = document.getElementById("topbar-domain");
const topbarDomainText = document.getElementById("topbar-domain-text");
const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");

let currentAudit = null;
let activeView = "overview";
let searchQuery = "";
let severityFilter = "all";
let chartInstances = [];

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function getScoreTone(score) {
    if (score >= 85) return { cls: "good", badge: "low", label: "Strong" };
    if (score >= 65) return { cls: "warn", badge: "med", label: "Needs Work" };
    return { cls: "bad", badge: "high", label: "Critical" };
}

function setStatus(message, type) {
    if (!statusBar) return;
    statusBar.textContent = message;
    statusBar.className = `status-bar ${type} animate-in`;
    statusBar.hidden = false;
}

function destroyCharts() {
    chartInstances.forEach((chart) => chart.destroy());
    chartInstances = [];
}

function setExportEnabled(enabled) {
    ["top-export-csv", "top-export-json", "top-export-html"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.disabled = !enabled;
    });
}

function filterIssues(issues, target) {
    const q = searchQuery.trim().toLowerCase();
    return issues.filter((issue) => {
        if (target !== "all" && issue.target !== target) return false;
        if (severityFilter !== "all" && issue.severity !== severityFilter) return false;
        if (!q) return true;
        return (
            (issue.title || "").toLowerCase().includes(q) ||
            (issue.desc || "").toLowerCase().includes(q) ||
            (issue.target || "").toLowerCase().includes(q)
        );
    });
}

function renderChipList(items, cls) {
    if (!items || !items.length) return `<span class="chip">None detected</span>`;
    return `<div class="chip-row">${items.map((item) => `<span class="chip ${cls || ""}">${escapeHtml(item)}</span>`).join("")}</div>`;
}

function renderMeter(percent, status) {
    const safePct = Math.max(0, Math.min(100, percent));
    return `<div class="meter"><div class="meter-fill ${status}" style="width: ${safePct}%"></div></div>`;
}

function renderIssuesTable(issues, emptyMessage) {
    if (!issues.length) {
        return `<div class="no-results">${escapeHtml(emptyMessage)}</div>`;
    }
    return `
        <div class="table-wrap">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Defect & Recommended Fix</th>
                        <th>Section</th>
                        <th>Severity</th>
                        <th>Impact</th>
                    </tr>
                </thead>
                <tbody>
                    ${issues.map((issue) => `
                        <tr>
                            <td>
                                <div class="issue-title">${escapeHtml(issue.title)}</div>
                                <div>${escapeHtml(issue.desc)}</div>
                            </td>
                            <td><span class="badge info">${escapeHtml((issue.target || "").replace("_", " ").toUpperCase())}</span></td>
                            <td><span class="badge ${escapeHtml(issue.severity)}">${escapeHtml((issue.severity || "").toUpperCase())}</span></td>
                            <td class="mono"><strong>+${escapeHtml(issue.gain)}</strong></td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `;
}

function renderToolbar() {
    return `
        <div class="toolbar">
            <input type="text" id="view-search" placeholder="Search defects or fixes..." value="${escapeHtml(searchQuery)}">
            <select id="view-severity">
                <option value="all" ${severityFilter === "all" ? "selected" : ""}>All Severities</option>
                <option value="high" ${severityFilter === "high" ? "selected" : ""}>High Only</option>
                <option value="med" ${severityFilter === "med" ? "selected" : ""}>Medium Only</option>
                <option value="low" ${severityFilter === "low" ? "selected" : ""}>Low Only</option>
            </select>
        </div>
    `;
}

function buildOverviewCharts(scores, issues) {
    const pillarCanvas = document.getElementById("chart-pillars");
    const severityCanvas = document.getElementById("chart-severity");

    if (pillarCanvas && window.Chart) {
        chartInstances.push(new Chart(pillarCanvas, {
            type: "bar",
            data: {
                labels: ["Technical (35%)", "On-Page (30%)", "AI / GEO (20%)", "Off-Page (15%)"],
                datasets: [{
                    label: "Score",
                    data: [
                        scores.technical || 0,
                        scores.on_page || 0,
                        scores.geo || 0,
                        scores.off_page || 0,
                    ],
                    backgroundColor: ["#156E46", "#1F8A5B", "#0F5435", "#4BA87E"],
                    borderRadius: 9,
                    maxBarThickness: 58,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: { duration: 650 },
                plugins: { legend: { display: false } },
                scales: {
                    y: { beginAtZero: true, max: 100, grid: { color: "#E2E9E5" } },
                    x: { grid: { display: false } },
                },
            },
        }));
    }

    if (severityCanvas && window.Chart) {
        const highCount = issues.filter((i) => i.severity === "high").length;
        const medCount = issues.filter((i) => i.severity === "med").length;
        const lowCount = issues.filter((i) => i.severity === "low").length;

        chartInstances.push(new Chart(severityCanvas, {
            type: "doughnut",
            data: {
                labels: ["High", "Medium", "Low"],
                datasets: [{
                    data: [highCount, medCount, lowCount],
                    backgroundColor: ["#B91C1C", "#D97706", "#156E46"],
                    borderWidth: 0,
                    hoverOffset: 6,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: "68%",
                animation: { duration: 650 },
                plugins: { legend: { position: "bottom" } },
            },
        }));
    }
}

function renderView() {
    if (!currentAudit || !workspaceEl) return;

    destroyCharts();

    const s = currentAudit.scores || {};
    const allIssues = s.issues || [];
    const page = currentAudit.details?.page || {};
    const crawl = currentAudit.details?.crawl_files || {};
    const ps = currentAudit.details?.pagespeed || {};
    const og = page.og_tags || {};
    const blockedBots = crawl.blocked_bots || {};

    breadcrumbEl.textContent = VIEW_TITLES[activeView] || "Overview";
    document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.view === activeView);
    });

    let html = "";

    if (activeView === "overview") {
        const overallTone = getScoreTone(s.overall || 0);
        const techTone = getScoreTone(s.technical || 0);
        const onPageTone = getScoreTone(s.on_page || 0);
        const offPageTone = getScoreTone(s.off_page || 0);
        const geoTone = getScoreTone(s.geo || 0);

        html = `
            <div class="bento-kpis animate-in">
                <button type="button" class="kpi-card hero" data-jump="issues">
                    <span class="kpi-label">Overall SEO Score</span>
                    <div class="kpi-value">${escapeHtml(s.overall ?? 0)}</div>
                    <div class="kpi-meta">${overallTone.label} • ${allIssues.length} defects detected</div>
                </button>
                <button type="button" class="kpi-card" data-jump="technical">
                    <span class="kpi-label">Technical (35%)</span>
                    <div class="kpi-value">${escapeHtml(s.technical ?? 0)}</div>
                    <div class="kpi-meta ${techTone.cls}">${techTone.label}</div>
                </button>
                <button type="button" class="kpi-card" data-jump="on_page">
                    <span class="kpi-label">On-Page (30%)</span>
                    <div class="kpi-value">${escapeHtml(s.on_page ?? 0)}</div>
                    <div class="kpi-meta ${onPageTone.cls}">${onPageTone.label}</div>
                </button>
                <button type="button" class="kpi-card" data-jump="geo">
                    <span class="kpi-label">AI / GEO (20%)</span>
                    <div class="kpi-value">${escapeHtml(s.geo ?? 0)}</div>
                    <div class="kpi-meta ${geoTone.cls}">${geoTone.label}</div>
                </button>
                <button type="button" class="kpi-card" data-jump="off_page">
                    <span class="kpi-label">Off-Page (15%)</span>
                    <div class="kpi-value">${escapeHtml(s.off_page ?? 0)}</div>
                    <div class="kpi-meta ${offPageTone.cls}">${offPageTone.label}</div>
                </button>
            </div>

            <div class="charts-grid animate-in delay-1">
                <div class="card" style="margin-bottom:0;">
                    <div class="card-header">
                        <div>
                            <div class="card-title">Score Breakdown by Pillar</div>
                            <div class="card-sub">Live weighted audit scores out of 100</div>
                        </div>
                    </div>
                    <div class="chart-box"><canvas id="chart-pillars"></canvas></div>
                </div>
                <div class="card" style="margin-bottom:0;">
                    <div class="card-header">
                        <div>
                            <div class="card-title">Defects by Severity</div>
                            <div class="card-sub">Priority distribution across all checks</div>
                        </div>
                    </div>
                    <div class="chart-box"><canvas id="chart-severity"></canvas></div>
                </div>
            </div>

            <div class="card animate-in delay-2" style="margin-top:20px;">
                <div class="card-header">
                    <div>
                        <div class="card-title">Prioritized Defects (${allIssues.length})</div>
                        <div class="card-sub">Direct live findings for ${escapeHtml(currentAudit.url)}</div>
                    </div>
                </div>
                ${renderToolbar()}
                ${renderIssuesTable(filterIssues(allIssues, "all"), "No defects match your current filter.")}
            </div>
        `;
    } else if (activeView === "issues") {
        html = `
            <div class="card animate-in">
                <div class="card-header">
                    <div>
                        <div class="card-title">All Website Defects (${allIssues.length})</div>
                        <div class="card-sub">Complete searchable list of missing items and fixes</div>
                    </div>
                </div>
                ${renderToolbar()}
                ${renderIssuesTable(filterIssues(allIssues, "all"), "No defects match your current filter.")}
            </div>
        `;
    } else if (activeView === "technical") {
        const tone = getScoreTone(s.technical || 0);
        const ttfbOk = (page.ttfb_ms || 0) <= 600;
        html = `
            <div class="card animate-in">
                <div class="card-header">
                    <div>
                        <div class="card-title">Technical SEO Analysis</div>
                        <div class="card-sub">Crawlability, HTTPS, indexability, and server response</div>
                    </div>
                    <span class="badge ${tone.badge}">${escapeHtml(s.technical ?? 0)} / 100</span>
                </div>
                <div class="bento-metrics">
                    <div class="bento-tile span-3">
                        <div class="tile-label">HTTP Status</div>
                        <div class="tile-value mono ${page.status_code === 200 ? "pass" : "fail"}">${escapeHtml(page.status_code ?? "N/A")}</div>
                    </div>
                    <div class="bento-tile span-3">
                        <div class="tile-label">Server TTFB</div>
                        <div class="tile-value mono ${ttfbOk ? "pass" : "warn"}">${escapeHtml(page.ttfb_ms || 0)} ms</div>
                        ${renderMeter(Math.min(100, (page.ttfb_ms || 0) / 10), ttfbOk ? "pass" : "warn")}
                    </div>
                    <div class="bento-tile span-3">
                        <div class="tile-label">HTTPS</div>
                        <div class="tile-value ${page.is_https ? "pass" : "fail"}">${page.is_https ? "Secure" : "Missing"}</div>
                    </div>
                    <div class="bento-tile span-3">
                        <div class="tile-label">Indexability</div>
                        <div class="tile-value ${page.noindex ? "fail" : "pass"}">${page.noindex ? "Noindex" : "Indexable"}</div>
                    </div>
                    <div class="bento-tile span-4">
                        <div class="tile-label">Crawl Files</div>
                        ${renderChipList([
                            crawl.robots_exists ? "robots.txt: Yes" : "robots.txt: No",
                            crawl.sitemap_exists ? "sitemap.xml: Yes" : "sitemap.xml: No",
                            page.has_viewport ? "Viewport: Yes" : "Viewport: No",
                        ], "")}
                    </div>
                    <div class="bento-tile span-8">
                        <div class="tile-label">Canonical Tag</div>
                        <div class="tile-value text-sm mono">${escapeHtml(page.canonical || "No canonical tag detected")}</div>
                    </div>
                    <div class="bento-tile span-12">
                        <div class="tile-label">Lighthouse / PageSpeed</div>
                        <div class="tile-value text-sm">${ps.available ? `Performance: ${escapeHtml(ps.performance_score)} | LCP: ${escapeHtml(ps.lcp_s)}s | CLS: ${escapeHtml(ps.cls)}` : "Free local crawl mode — Core Web Vitals API not connected."}</div>
                    </div>
                </div>
                ${renderToolbar()}
                ${renderIssuesTable(filterIssues(allIssues, "technical"), "No Technical SEO defects found.")}
            </div>
        `;
    } else if (activeView === "on_page") {
        const tone = getScoreTone(s.on_page || 0);
        const titleLen = page.title_length || 0;
        const metaLen = page.meta_description_length || 0;
        const titleOk = titleLen >= 30 && titleLen <= 65;
        const metaOk = metaLen >= 100 && metaLen <= 170;
        html = `
            <div class="card animate-in">
                <div class="card-header">
                    <div>
                        <div class="card-title">On-Page SEO Analysis</div>
                        <div class="card-sub">Character lengths, content depth, headings, and image optimization</div>
                    </div>
                    <span class="badge ${tone.badge}">${escapeHtml(s.on_page ?? 0)} / 100</span>
                </div>
                <div class="bento-metrics">
                    <div class="bento-tile span-3">
                        <div class="tile-top">
                            <span class="tile-label">Title Length</span>
                            <span class="badge ${titleOk ? "low" : "med"}">30–65</span>
                        </div>
                        <div class="tile-value mono ${titleOk ? "pass" : "warn"}">${escapeHtml(titleLen)} chars</div>
                        ${renderMeter((titleLen / 65) * 100, titleOk ? "pass" : "warn")}
                    </div>
                    <div class="bento-tile span-3">
                        <div class="tile-top">
                            <span class="tile-label">Meta Length</span>
                            <span class="badge ${metaOk ? "low" : "high"}">100–170</span>
                        </div>
                        <div class="tile-value mono ${metaOk ? "pass" : "fail"}">${escapeHtml(metaLen)} chars</div>
                        ${renderMeter((metaLen / 170) * 100, metaOk ? "pass" : "fail")}
                    </div>
                    <div class="bento-tile span-3">
                        <div class="tile-label">Word Count</div>
                        <div class="tile-value mono ${page.word_count >= 300 ? "pass" : "warn"}">${escapeHtml(page.word_count || 0)}</div>
                        ${renderMeter((page.word_count || 0) / 6, page.word_count >= 300 ? "pass" : "warn")}
                    </div>
                    <div class="bento-tile span-3">
                        <div class="tile-label">Images Missing Alt</div>
                        <div class="tile-value mono ${page.images_missing_alt === 0 ? "pass" : "warn"}">${escapeHtml(page.images_missing_alt || 0)} / ${escapeHtml(page.images_total || 0)}</div>
                    </div>
                    <div class="bento-tile span-6">
                        <div class="tile-label">Title Tag Preview</div>
                        <div class="tile-value text-sm">${escapeHtml(page.title || "Missing <title> tag")}</div>
                    </div>
                    <div class="bento-tile span-6">
                        <div class="tile-label">Meta Description Preview</div>
                        <div class="tile-value text-sm">${escapeHtml(page.meta_description || "Missing <meta name='description'> tag")}</div>
                    </div>
                    <div class="bento-tile span-6">
                        <div class="tile-label">H1 Heading (${escapeHtml(page.h1_count || 0)} found)</div>
                        <div class="tile-value text-sm">${escapeHtml(page.h1_text || "No H1 heading detected")}</div>
                    </div>
                    <div class="bento-tile span-6">
                        <div class="tile-label">Structure & Open Graph</div>
                        ${renderChipList([
                            `H2: ${page.h2_count || 0}`,
                            `H3: ${page.h3_count || 0}`,
                            `Lists: ${page.lists_count || 0}`,
                            `OG Title: ${og.og_title ? "Yes" : "No"}`,
                            `OG Desc: ${og.og_description ? "Yes" : "No"}`,
                            `OG Img: ${og.og_image ? "Yes" : "No"}`,
                        ], "")}
                    </div>
                </div>
                ${renderToolbar()}
                ${renderIssuesTable(filterIssues(allIssues, "on_page"), "No On-Page SEO defects found.")}
            </div>
        `;
    } else if (activeView === "off_page") {
        const tone = getScoreTone(s.off_page || 0);
        html = `
            <div class="card animate-in">
                <div class="card-header">
                    <div>
                        <div class="card-title">Off-Page & Trust Signals</div>
                        <div class="card-sub">On-site E-E-A-T trust pages, social profiles, and link structure</div>
                    </div>
                    <span class="badge ${tone.badge}">${escapeHtml(s.off_page ?? 0)} / 100</span>
                </div>
                <div class="bento-metrics">
                    <div class="bento-tile span-4">
                        <div class="tile-label">Internal Links</div>
                        <div class="tile-value mono pass">${escapeHtml(page.internal_links || 0)}</div>
                    </div>
                    <div class="bento-tile span-4">
                        <div class="tile-label">External Links</div>
                        <div class="tile-value mono">${escapeHtml(page.external_links || 0)}</div>
                    </div>
                    <div class="bento-tile span-4">
                        <div class="tile-label">Empty Anchors</div>
                        <div class="tile-value mono ${page.empty_anchors === 0 ? "pass" : "warn"}">${escapeHtml(page.empty_anchors || 0)}</div>
                    </div>
                    <div class="bento-tile span-6">
                        <div class="tile-label">Trust Pages Detected</div>
                        ${renderChipList(page.trust_pages || [], "good")}
                    </div>
                    <div class="bento-tile span-6">
                        <div class="tile-label">Social Profiles Found</div>
                        ${renderChipList(page.social_profiles || [], "")}
                    </div>
                    <div class="bento-tile span-12">
                        <div class="tile-label">Direct Contact Links</div>
                        ${renderChipList([
                            page.has_mailto ? "mailto: Present" : "mailto: Missing",
                            page.has_tel ? "tel: Present" : "tel: Missing",
                        ], "")}
                    </div>
                </div>
                ${renderToolbar()}
                ${renderIssuesTable(filterIssues(allIssues, "off_page"), "No Off-Page & Trust defects found.")}
            </div>
        `;
    } else if (activeView === "geo") {
        const tone = getScoreTone(s.geo || 0);
        const botEntries = Object.entries(blockedBots).map(([bot, blocked]) => `
            <tr>
                <td class="mono"><strong>${escapeHtml(bot)}</strong></td>
                <td><span class="badge ${blocked ? "high" : "low"}">${blocked ? "Blocked" : "Allowed"}</span></td>
            </tr>
        `).join("");
        html = `
            <div class="card animate-in">
                <div class="card-header">
                    <div>
                        <div class="card-title">AI / GEO Readiness Analysis</div>
                        <div class="card-sub">Structured data, AI bot access, and answer-friendly formatting</div>
                    </div>
                    <span class="badge ${tone.badge}">${escapeHtml(s.geo ?? 0)} / 100</span>
                </div>
                <div class="bento-metrics">
                    <div class="bento-tile span-3">
                        <div class="tile-label">/llms.txt</div>
                        <div class="tile-value ${crawl.llms_txt_exists ? "pass" : "warn"}">${crawl.llms_txt_exists ? "Found" : "Missing"}</div>
                    </div>
                    <div class="bento-tile span-3">
                        <div class="tile-label">Question H2s</div>
                        <div class="tile-value mono">${escapeHtml(page.question_h2s || 0)}</div>
                    </div>
                    <div class="bento-tile span-3">
                        <div class="tile-label">Answer Blocks</div>
                        <div class="tile-value mono ${page.direct_answer_blocks > 0 ? "pass" : "fail"}">${escapeHtml(page.direct_answer_blocks || 0)}</div>
                    </div>
                    <div class="bento-tile span-3">
                        <div class="tile-label">Numeric Facts</div>
                        <div class="tile-value mono">${escapeHtml(page.stat_density || 0)}</div>
                    </div>
                    <div class="bento-tile span-12">
                        <div class="tile-label">JSON-LD Schema Types</div>
                        ${renderChipList(page.schema_types || [], "good")}
                    </div>
                </div>
                ${botEntries ? `
                    <div class="table-wrap" style="margin-bottom:20px;">
                        <table class="data-table">
                            <thead>
                                <tr><th>AI Crawler Bot</th><th>robots.txt Access</th></tr>
                            </thead>
                            <tbody>${botEntries}</tbody>
                        </table>
                    </div>
                ` : ""}
                ${renderToolbar()}
                ${renderIssuesTable(filterIssues(allIssues, "geo"), "No AI / GEO defects found.")}
            </div>
        `;
    }

    workspaceEl.innerHTML = html;

    if (activeView === "overview") {
        buildOverviewCharts(s, allIssues);
    }

    workspaceEl.querySelectorAll("[data-jump]").forEach((el) => {
        el.addEventListener("click", () => {
            activeView = el.dataset.jump;
            searchQuery = "";
            severityFilter = "all";
            renderView();
        });
    });

    const viewSearch = document.getElementById("view-search");
    const viewSeverity = document.getElementById("view-severity");
    if (viewSearch) {
        viewSearch.addEventListener("input", (e) => {
            searchQuery = e.target.value;
            renderView();
        });
    }
    if (viewSeverity) {
        viewSeverity.addEventListener("change", (e) => {
            severityFilter = e.target.value;
            renderView();
        });
    }

    if (window.lucide) lucide.createIcons();
}

function getSafeFilename(url) {
    return (url || "sitepulse-audit")
        .replace(/^https?:\/\//, "")
        .replace(/[^a-z0-9.-]+/gi, "_")
        .replace(/^_+|_+$/g, "");
}

function triggerDownload(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
}

function downloadJson() {
    if (!currentAudit) return;
    triggerDownload(
        JSON.stringify(currentAudit, null, 2),
        `sitepulse-${getSafeFilename(currentAudit.url)}.json`,
        "application/json"
    );
}

function downloadCsv() {
    if (!currentAudit) return;
    const issues = currentAudit.scores?.issues || [];
    const header = ["Title", "Description", "Section", "Severity", "Point Gain"];
    const rows = issues.map((i) => [
        `"${String(i.title || "").replace(/"/g, '""')}"`,
        `"${String(i.desc || "").replace(/"/g, '""')}"`,
        `"${String(i.target || "").replace(/"/g, '""')}"`,
        `"${String(i.severity || "").replace(/"/g, '""')}"`,
        i.gain ?? 0,
    ].join(","));
    triggerDownload(
        [header.join(","), ...rows].join("\n"),
        `sitepulse-defects-${getSafeFilename(currentAudit.url)}.csv`,
        "text/csv"
    );
}

function downloadHtml() {
    if (!currentAudit) return;
    const s = currentAudit.scores || {};
    const page = currentAudit.details?.page || {};
    const crawl = currentAudit.details?.crawl_files || {};
    const issues = s.issues || [];
    const rows = issues.map((i) => `
        <tr>
            <td><strong>${escapeHtml(i.title)}</strong><br><small>${escapeHtml(i.desc)}</small></td>
            <td>${escapeHtml((i.target || "").replace("_", " ").toUpperCase())}</td>
            <td>${escapeHtml((i.severity || "").toUpperCase())}</td>
            <td>+${escapeHtml(i.gain)}</td>
        </tr>
    `).join("") || `<tr><td colspan="4">No defects found.</td></tr>`;

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>SitePulse Audit Report — ${escapeHtml(currentAudit.url)}</title>
<style>
body { font-family: Inter, Arial, sans-serif; color: #0F2119; max-width: 920px; margin: 40px auto; padding: 0 20px; }
h1 { color: #156E46; margin-bottom: 4px; }
.meta { color: #3D5247; font-size: 13px; margin-bottom: 24px; }
.grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 24px; }
.box { border: 1px solid #DCE4DF; border-radius: 10px; padding: 12px; text-align: center; background: #F7F9F8; }
.box span { display: block; font-size: 12px; color: #3D5247; margin-bottom: 4px; }
.box strong { font-size: 24px; color: #156E46; }
.facts { background: #F1F8F4; border: 1px solid #C6E3D2; border-radius: 10px; padding: 14px; font-size: 13px; line-height: 1.7; margin-bottom: 24px; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 1px solid #DCE4DF; padding: 10px; text-align: left; font-size: 13px; vertical-align: top; }
th { background: #E6F4EC; color: #0B3A25; }
</style>
</head>
<body>
<h1>SitePulse SEO & GEO Audit Report</h1>
<div class="meta">URL: ${escapeHtml(currentAudit.url)} | Generated: ${escapeHtml(new Date().toLocaleString())}</div>
<div class="grid">
<div class="box"><span>Overall</span><strong>${escapeHtml(s.overall)}</strong></div>
<div class="box"><span>Technical</span><strong>${escapeHtml(s.technical)}</strong></div>
<div class="box"><span>On-Page</span><strong>${escapeHtml(s.on_page)}</strong></div>
<div class="box"><span>AI / GEO</span><strong>${escapeHtml(s.geo)}</strong></div>
<div class="box"><span>Off-Page</span><strong>${escapeHtml(s.off_page)}</strong></div>
</div>
<div class="facts">
<strong>Title (${escapeHtml(page.title_length || 0)} chars):</strong> ${escapeHtml(page.title || "Missing")}<br>
<strong>Meta Description (${escapeHtml(page.meta_description_length || 0)} chars):</strong> ${escapeHtml(page.meta_description || "Missing")}<br>
<strong>H1:</strong> ${escapeHtml(page.h1_text || "Missing")} | <strong>Words:</strong> ${escapeHtml(page.word_count || 0)} | <strong>TTFB:</strong> ${escapeHtml(page.ttfb_ms || 0)} ms<br>
<strong>HTTPS:</strong> ${page.is_https ? "Yes" : "No"} | <strong>robots.txt:</strong> ${crawl.robots_exists ? "Yes" : "No"} | <strong>sitemap.xml:</strong> ${crawl.sitemap_exists ? "Yes" : "No"} | <strong>llms.txt:</strong> ${crawl.llms_txt_exists ? "Yes" : "No"}
</div>
<h2>Defects & Recommended Fixes (${issues.length})</h2>
<table>
<thead><tr><th>Defect & Fix</th><th>Section</th><th>Severity</th><th>Gain</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</body>
</html>`;

    triggerDownload(html, `sitepulse-report-${getSafeFilename(currentAudit.url)}.html`, "text/html");
}

async function runAudit(event) {
    event.preventDefault();
    const url = urlInput.value.trim();
    if (!url) return;

    auditBtn.disabled = true;
    auditBtn.innerHTML = `<i data-lucide="loader-2"></i><span>Auditing...</span>`;
    if (window.lucide) lucide.createIcons();
    setStatus("Scanning live HTML, crawl files, AI bots, and scoring all 4 pillars...", "info");

    try {
        const res = await fetch(`${API_BASE}/api/audit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url }),
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.detail || "Audit request failed.");
        }

        currentAudit = data;
        activeView = "overview";
        searchQuery = "";
        severityFilter = "all";

        emptyState.hidden = true;
        workspaceEl.hidden = false;
        topbarDomain.hidden = false;
        topbarDomainText.textContent = data.url;
        setExportEnabled(true);

        setStatus(`Live audit complete for ${data.url}.`, "success");
        renderView();
    } catch (err) {
        setStatus(`Error: ${err.message}`, "error");
    } finally {
        auditBtn.disabled = false;
        auditBtn.innerHTML = `<i data-lucide="zap"></i><span>Run Live Audit</span>`;
        if (window.lucide) lucide.createIcons();
    }
}

document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
        activeView = btn.dataset.view;
        searchQuery = "";
        severityFilter = "all";
        sidebar.classList.remove("open");
        sidebarBackdrop.classList.remove("open");
        if (currentAudit) {
            renderView();
        } else {
            breadcrumbEl.textContent = VIEW_TITLES[activeView] || "Overview";
        }
    });
});

document.getElementById("collapse-btn").addEventListener("click", () => {
    sidebar.classList.toggle("collapsed");
});

document.getElementById("mobile-menu-btn").addEventListener("click", () => {
    sidebar.classList.add("open");
    sidebarBackdrop.classList.add("open");
});

sidebarBackdrop.addEventListener("click", () => {
    sidebar.classList.remove("open");
    sidebarBackdrop.classList.remove("open");
});

document.getElementById("top-export-json").addEventListener("click", downloadJson);
document.getElementById("top-export-csv").addEventListener("click", downloadCsv);
document.getElementById("top-export-html").addEventListener("click", downloadHtml);
document.getElementById("nav-download-json").addEventListener("click", downloadJson);
document.getElementById("nav-download-csv").addEventListener("click", downloadCsv);
document.getElementById("nav-download-html").addEventListener("click", downloadHtml);

form.addEventListener("submit", runAudit);

if (window.lucide) lucide.createIcons();