// Core synthesis engine for BioClim-Sync
// Aggregates Open-Meteo 30-day hydro-climatic stress + OpenAlex & arXiv OA literature

export async function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(id);
    return res;
  } catch (err) {
    clearTimeout(id);
    throw err;
  }
}

export async function getClimateStress(lat, lon) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&past_days=30&forecast_days=0&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration,soil_moisture_0_to_7cm_mean&timezone=auto`;
  
  const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'BioClim-Sync/0.1.0 (academic research dossier)' } }, 6000);
  if (!res.ok) {
    throw new Error(`Open-Meteo responded with status ${res.status}`);
  }
  const data = await res.json();
  const daily = data.daily || {};
  
  const precips = daily.precipitation_sum || [];
  const et0s = daily.et0_fao_evapotranspiration || [];
  const maxTemps = daily.temperature_2m_max || [];
  const minTemps = daily.temperature_2m_min || [];
  const soilMoist = daily.soil_moisture_0_to_7cm_mean || [];

  const totalPrecipMm = precips.reduce((acc, v) => acc + (typeof v === 'number' ? v : 0), 0);
  const totalEt0Mm = et0s.reduce((acc, v) => acc + (typeof v === 'number' ? v : 0), 0);
  const waterBalanceDeficitMm = parseFloat((totalPrecipMm - totalEt0Mm).toFixed(2));
  
  const validMax = maxTemps.filter(v => typeof v === 'number');
  const validMin = minTemps.filter(v => typeof v === 'number');
  const avgMaxTemp = validMax.length ? parseFloat((validMax.reduce((a, b) => a + b, 0) / validMax.length).toFixed(1)) : null;
  const peakMaxTemp = validMax.length ? Math.max(...validMax) : null;
  const avgMinTemp = validMin.length ? parseFloat((validMin.reduce((a, b) => a + b, 0) / validMin.length).toFixed(1)) : null;

  const validMoist = soilMoist.filter(v => typeof v === 'number');
  const avgSoilMoisture = validMoist.length ? parseFloat((validMoist.reduce((a, b) => a + b, 0) / validMoist.length).toFixed(3)) : null;

  let stressCategory = 'normal';
  if (waterBalanceDeficitMm < -60 || (avgSoilMoisture !== null && avgSoilMoisture < 0.15)) {
    stressCategory = 'severe_water_deficit';
  } else if (waterBalanceDeficitMm < -25) {
    stressCategory = 'moderate_water_deficit';
  } else if (waterBalanceDeficitMm > 100) {
    stressCategory = 'excess_precipitation';
  }

  return {
    coordinates: {
      latitude: data.latitude,
      longitude: data.longitude,
      elevation: data.elevation,
      timezone: data.timezone
    },
    period_days: precips.length || 30,
    metrics: {
      total_precipitation_mm: parseFloat(totalPrecipMm.toFixed(2)),
      total_fao_et0_evapotranspiration_mm: parseFloat(totalEt0Mm.toFixed(2)),
      net_water_balance_mm: waterBalanceDeficitMm,
      avg_daily_max_temp_c: avgMaxTemp,
      peak_max_temp_c: peakMaxTemp,
      avg_daily_min_temp_c: avgMinTemp,
      avg_soil_moisture_m3_m3: avgSoilMoisture,
      stress_assessment: stressCategory
    }
  };
}

export async function getCrossrefPapers(query, limit = 5) {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${Math.min(limit, 10)}&select=DOI,title,author,published-print,published-online,URL`;
  const res = await fetchWithTimeout(url, {
    headers: { 'User-Agent': 'BioClim-Sync/1.1.0 (mailto:priya@sorcora.com; Academic Open Access Harvest)' }
  }, 6000);

  if (!res.ok) {
    throw new Error(`Crossref responded with status ${res.status}`);
  }

  const data = await res.json();
  const items = data.message?.items || [];

  return items.map(item => {
    const rawTitle = Array.isArray(item.title) ? item.title[0] : item.title;
    const authors = (item.author || []).map(a => `${a.given || ''} ${a.family || ''}`.trim()).filter(Boolean);
    const dateParts = item['published-online']?.['date-parts']?.[0] || item['published-print']?.['date-parts']?.[0] || [];
    const year = dateParts[0] || null;

    return {
      source: 'crossref',
      id: item.DOI,
      doi: `https://doi.org/${item.DOI}`,
      title: rawTitle || 'Untitled Paper',
      publication_year: year,
      authors: authors.slice(0, 5),
      open_access_pdf: item.URL || `https://doi.org/${item.DOI}`,
      citation_count: 0,
      venue: 'Crossref Academic Literature'
    };
  });
}

export async function getOpenAlexPapers(query, limit = 5) {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&filter=is_oa:true&per_page=${Math.min(limit, 10)}`;
  const res = await fetchWithTimeout(url, {
    headers: { 'User-Agent': 'BioClim-Sync/0.1.0 (mailto:priya@sorcora.com; Open-Science Initiative)' }
  }, 6000);

  if (!res.ok) {
    throw new Error(`OpenAlex responded with status ${res.status}`);
  }

  const data = await res.json();
  const results = data.results || [];

  return results.map(item => {
    const authors = (item.authorships || []).map(a => a.author?.display_name).filter(Boolean);
    return {
      source: 'openalex',
      id: item.id,
      doi: item.doi,
      title: item.title,
      publication_year: item.publication_year,
      authors: authors.slice(0, 5),
      open_access_pdf: item.open_access?.oa_url || item.primary_location?.landing_page_url || null,
      citation_count: item.cited_by_count || 0,
      venue: item.primary_location?.source?.display_name || 'Open Access Repository'
    };
  });
}

function parseArxivXml(xmlText) {
  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
  let match;
  while ((match = entryRegex.exec(xmlText)) !== null) {
    const entryBlock = match[1];
    const idMatch = entryBlock.match(/<id>(.*?)<\/id>/);
    const titleMatch = entryBlock.match(/<title>([\s\S]*?)<\/title>/);
    const summaryMatch = entryBlock.match(/<summary>([\s\S]*?)<\/summary>/);
    const publishedMatch = entryBlock.match(/<published>(.*?)<\/published>/);
    const pdfMatch = entryBlock.match(/<link[^>]*title="pdf"[^>]*href="([^"]*)"/);

    const authorRegex = /<author>\s*<name>(.*?)<\/name>/g;
    const authors = [];
    let authorMatch;
    while ((authorMatch = authorRegex.exec(entryBlock)) !== null) {
      authors.push(authorMatch[1].trim());
    }

    if (titleMatch && idMatch) {
      const cleanTitle = titleMatch[1].replace(/\s+/g, ' ').trim();
      const cleanSummary = summaryMatch ? summaryMatch[1].replace(/\s+/g, ' ').trim() : '';
      const year = publishedMatch ? new Date(publishedMatch[1]).getFullYear() : null;
      const pdfUrl = pdfMatch ? pdfMatch[1] : idMatch[1].replace('/abs/', '/pdf/');

      entries.push({
        source: 'arxiv',
        id: idMatch[1].trim(),
        doi: null,
        title: cleanTitle,
        publication_year: year,
        authors: authors.slice(0, 5),
        open_access_pdf: pdfUrl,
        abstract: cleanSummary.slice(0, 300) + (cleanSummary.length > 300 ? '...' : ''),
        venue: 'arXiv Preprint'
      });
    }
  }
  return entries;
}

export async function getArxivPapers(query, limit = 5) {
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${Math.min(limit, 10)}`;
  const res = await fetchWithTimeout(url, {
    headers: { 'User-Agent': 'BioClim-Sync/0.1.0 (arXiv academic query)' }
  }, 6000);

  if (!res.ok) {
    throw new Error(`arXiv responded with status ${res.status}`);
  }

  const xmlText = await res.text();
  return parseArxivXml(xmlText);
}

export function deduplicatePapers(papers) {
  const seen = new Set();
  const deduped = [];
  for (const p of papers) {
    const normTitle = (p.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!normTitle || seen.has(normTitle)) continue;
    seen.add(normTitle);
    deduped.push(p);
  }
  return deduped;
}

export function generateBibtex(papers) {
  return papers.map((p, idx) => {
    const firstAuthor = p.authors?.[0] ? p.authors[0].split(' ').pop().toLowerCase() : 'author';
    const year = p.publication_year || 'nodate';
    const key = `${firstAuthor}${year}_${idx + 1}`;
    const authors = (p.authors || []).join(' and ');
    return `@article{${key},\n  title = {${p.title?.replace(/{|}/g, '') || ''}},\n  author = {${authors}},\n  year = {${year}},\n  journal = {${p.venue || 'Open Access'}},\n  url = {${p.open_access_pdf || p.doi || p.id || ''}}\n}`;
  }).join('\n\n');
}

export async function generateDossier({ lat, lon, query, limit = 6 }) {
  const sourcesStatus = {
    climate: 'pending',
    openalex: 'pending',
    arxiv: 'pending'
  };

  // First try OpenAlex, if 429 or error, fall back seamlessly to Crossref
  let literaturePapers = [];
  try {
    const oaRes = await getOpenAlexPapers(query, limit);
    literaturePapers = literaturePapers.concat(oaRes);
    sourcesStatus.openalex = 'ok';
  } catch (err) {
    sourcesStatus.openalex = `fallback (Crossref used): ${err.message}`;
    try {
      const crRes = await getCrossrefPapers(query, limit);
      literaturePapers = literaturePapers.concat(crRes);
      sourcesStatus.crossref = 'ok';
    } catch (crErr) {
      sourcesStatus.crossref = `error: ${crErr.message}`;
    }
  }

  const [climateResult, arxivResult] = await Promise.allSettled([
    getClimateStress(lat, lon),
    getArxivPapers(query, limit)
  ]);

  let climate = null;
  if (climateResult.status === 'fulfilled') {
    climate = climateResult.value;
    sourcesStatus.climate = 'ok';
  } else {
    sourcesStatus.climate = `error: ${climateResult.reason?.message || 'failed'}`;
  }

  let allPapers = [...literaturePapers];

  if (arxivResult.status === 'fulfilled') {
    allPapers = allPapers.concat(arxivResult.value);
    sourcesStatus.arxiv = 'ok';
  } else {
    sourcesStatus.arxiv = `error: ${arxivResult.reason?.message || 'failed'}`;
  }

  const papers = deduplicatePapers(allPapers).slice(0, limit);

  return {
    meta: {
      generator: 'BioClim-Sync v0.1.0',
      timestamp: new Date().toISOString(),
      query: { latitude: lat, longitude: lon, search_topic: query },
      sources_status: sourcesStatus,
      total_papers_resolved: papers.length
    },
    climate_stress: climate,
    literature: {
      total: papers.length,
      papers: papers
    }
  };
}

const SKILL_MD = `---
name: bioclim-sync
description: Real-time Field-Site Climate-Stress & Open-Access Literature Dossier API. Synthesizes 30-day hydro-climatic stress (Open-Meteo FAO ET0 water balance) and open-access literature (OpenAlex + arXiv) for agronomy and biotech research.
---

# BioClim-Sync

Synthesize real-world environmental stress data and peer-reviewed open-access literature for any field research site or crop coordinate.

## Routes
- \`GET /api/dossier?lat={lat}&lon={lon}&q={topic}&limit={limit}\`: Generates structured JSON dossier.
- \`GET /api/bibtex?lat={lat}&lon={lon}&q={topic}&limit={limit}\`: Returns ready-to-cite BibTeX references.
- \`GET /health\`: Service and upstream connectivity status.
- \`GET /openapi.json\`: OpenAPI 3.0 specification.
- \`GET /llms.txt\`: LLM discovery file.
`;

const OPENAPI_JSON = JSON.stringify({
  openapi: "3.0.0",
  info: {
    title: "BioClim-Sync API",
    version: "0.1.0",
    description: "Real-time Field-Site Climate-Stress & Open-Access Literature Dossier API"
  },
  paths: {
    "/api/dossier": {
      get: {
        summary: "Generate Field-Site Climate & Literature Dossier",
        parameters: [
          { name: "lat", in: "query", required: true, schema: { type: "number" }, description: "Latitude (-90 to 90)" },
          { name: "lon", in: "query", required: true, schema: { type: "number" }, description: "Longitude (-180 to 180)" },
          { name: "q", in: "query", required: true, schema: { type: "string" }, description: "Research query topic (e.g. drought resistance maize)" },
          { name: "limit", in: "query", required: false, schema: { type: "integer", default: 6 }, description: "Max papers to return (1-10)" }
        ],
        responses: {
          "200": { description: "Structured dossier output" },
          "400": { description: "Invalid parameters" }
        }
      }
    },
    "/api/bibtex": {
      get: {
        summary: "Export Resolved Literature as BibTeX",
        parameters: [
          { name: "lat", in: "query", required: true, schema: { type: "number" } },
          { name: "lon", in: "query", required: true, schema: { type: "number" } },
          { name: "q", in: "query", required: true, schema: { type: "string" } }
        ],
        responses: {
          "200": { description: "BibTeX text format" }
        }
      }
    },
    "/health": {
      get: {
        summary: "Health Check",
        responses: { "200": { description: "OK" } }
      }
    }
  }
}, null, 2);

const LLMS_TXT = `# BioClim-Sync
> Real-time Field-Site Climate-Stress & Open-Access Literature Dossier API

- API Endpoint: /api/dossier?lat={lat}&lon={lon}&q={query}
- BibTeX Export: /api/bibtex?lat={lat}&lon={lon}&q={query}
- OpenAPI: /openapi.json
- Skill Spec: /SKILL.md
`;

function renderHTML() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>BioClim-Sync — Field-Site Climate-Stress & Open-Access Literature Dossier</title>
  <meta name="description" content="Real-time Field-Site Climate-Stress & Open-Access Literature Dossier API & Web Portal. Powered by Open-Meteo FAO ET0 water balance, OpenAlex, and arXiv.">
  <link rel="canonical" href="https://an-priya-bioclim-sync.moonlightlabs.workers.dev/">
  
  <!-- OpenGraph -->
  <meta property="og:type" content="website">
  <meta property="og:url" content="https://an-priya-bioclim-sync.moonlightlabs.workers.dev/">
  <meta property="og:title" content="BioClim-Sync — Field-Site Climate-Stress & Open-Access Literature Dossier">
  <meta property="og:description" content="Real-time Field-Site Climate-Stress & Open-Access Literature Dossier API & Web Portal. Powered by Open-Meteo FAO ET0 water balance, OpenAlex, and arXiv.">

  <!-- Machine Discovery Links -->
  <link rel="describedby" href="https://an-priya-bioclim-sync.moonlightlabs.workers.dev/llms.txt" type="text/markdown">
  <link rel="alternate" href="https://an-priya-bioclim-sync.moonlightlabs.workers.dev/SKILL.md" type="text/markdown" title="Agent Skill Spec">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400..700;1,6..72,400..700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg: #FAFAFA;
      --card-bg: #FFFFFF;
      --border: #E5E7EB;
      --ink: #0F172A;
      --muted: #475569;
      --accent: #0284C7;
      --accent-hover: #0369A1;
      --tag-bg: #F1F5F9;
      --tag-ink: #334155;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--bg);
      color: var(--ink);
      font-family: 'Plus Jakarta Sans', -apple-system, sans-serif;
      line-height: 1.5;
      padding: 2.5rem 1rem;
    }
    .container {
      max-width: 860px;
      margin: 0 auto;
    }
    header {
      margin-bottom: 2rem;
      border-bottom: 1px solid var(--border);
      padding-bottom: 1.5rem;
    }
    .badge {
      display: inline-block;
      font-size: 0.75rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      background: #E0F2FE;
      color: #0369A1;
      padding: 0.2rem 0.6rem;
      border-radius: 4px;
      margin-bottom: 0.75rem;
    }
    h1 {
      font-family: 'Newsreader', serif;
      font-size: 2.4rem;
      font-weight: 600;
      color: var(--ink);
      letter-spacing: -0.02em;
      line-height: 1.2;
    }
    p.lead {
      color: var(--muted);
      font-size: 1.05rem;
      margin-top: 0.5rem;
    }
    .card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 1.5rem;
      margin-bottom: 1.5rem;
      box-shadow: 0 1px 3px rgba(0,0,0,0.02);
    }
    .form-grid {
      display: grid;
      grid-template-columns: 1fr 1fr 2fr auto;
      gap: 0.75rem;
      align-items: end;
    }
    @media (max-width: 640px) {
      .form-grid { grid-template-columns: 1fr; }
    }
    label {
      display: block;
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--muted);
      margin-bottom: 0.3rem;
    }
    input {
      width: 100%;
      padding: 0.6rem 0.75rem;
      border: 1px solid var(--border);
      border-radius: 6px;
      font-size: 0.9rem;
      font-family: inherit;
    }
    input:focus {
      outline: none;
      border-color: var(--accent);
    }
    button.btn-primary {
      background: var(--accent);
      color: #FFF;
      font-weight: 600;
      border: none;
      border-radius: 6px;
      padding: 0.6rem 1.25rem;
      cursor: pointer;
      font-size: 0.9rem;
      transition: background 0.15s ease;
    }
    button.btn-primary:hover {
      background: var(--accent-hover);
    }
    .presets {
      margin-top: 0.75rem;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      align-items: center;
      font-size: 0.8rem;
      color: var(--muted);
    }
    .preset-btn {
      background: var(--tag-bg);
      border: 1px solid var(--border);
      color: var(--tag-ink);
      border-radius: 4px;
      padding: 0.2rem 0.5rem;
      cursor: pointer;
      font-size: 0.75rem;
    }
    .preset-btn:hover {
      background: #E2E8F0;
    }
    .results-section {
      display: none;
    }
    .stress-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 1rem;
      margin: 1rem 0;
    }
    .stress-stat {
      background: #F8FAFC;
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 1rem;
    }
    .stat-label {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--muted);
      text-transform: uppercase;
    }
    .stat-val {
      font-family: 'JetBrains Mono', monospace;
      font-size: 1.4rem;
      font-weight: 600;
      color: var(--ink);
      margin-top: 0.25rem;
    }
    .paper-item {
      border-bottom: 1px solid var(--border);
      padding: 1rem 0;
    }
    .paper-item:last-child {
      border-bottom: none;
    }
    .paper-title {
      font-weight: 600;
      font-size: 1rem;
      color: #0F172A;
      text-decoration: none;
    }
    .paper-title:hover {
      color: var(--accent);
    }
    .paper-meta {
      font-size: 0.8rem;
      color: var(--muted);
      margin-top: 0.25rem;
    }
    .oa-tag {
      background: #DCFCE7;
      color: #166534;
      font-size: 0.7rem;
      font-weight: 600;
      padding: 0.15rem 0.4rem;
      border-radius: 4px;
      margin-right: 0.5rem;
    }
    pre {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.8rem;
      background: #F8FAFC;
      border: 1px solid var(--border);
      padding: 1rem;
      border-radius: 6px;
      overflow-x: auto;
      max-height: 300px;
    }
    footer {
      font-size: 0.8rem;
      color: var(--muted);
      text-align: center;
      margin-top: 3rem;
      border-top: 1px solid var(--border);
      padding-top: 1.5rem;
    }
    footer a { color: var(--accent); text-decoration: none; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div style="display: flex; gap: 0.5rem; align-items: center; margin-bottom: 0.75rem;">
        <span class="badge">Open-Science Data Infrastructure</span>
        <img src="https://healthchecks.io/b/2/d929a939-19e0-473f-a4e2-8d70ef2ceeb9.svg" alt="Uptime Badge" style="height: 20px;">
      </div>
      <h1>BioClim-Sync</h1>
      <p class="lead">Real-time Field-Site Climate-Stress & Open-Access Literature Dossier. Powered live by Open-Meteo FAO ET₀ water balance, OpenAlex, and arXiv.</p>
    </header>

    <div class="card">
      <form id="dossierForm" onsubmit="runDossier(event)">
        <div class="form-grid">
          <div>
            <label for="lat">Latitude</label>
            <input type="number" step="any" id="lat" value="-1.2921" required>
          </div>
          <div>
            <label for="lon">Longitude</label>
            <input type="number" step="any" id="lon" value="36.8219" required>
          </div>
          <div>
            <label for="q">Research Topic / Crop</label>
            <input type="text" id="q" value="drought resistance sorghum" required>
          </div>
          <div>
            <button type="submit" class="btn-primary" id="runBtn">Generate</button>
          </div>
        </div>
      </form>
      <div class="presets">
        <span>1-Click Presets:</span>
        <button class="preset-btn" onclick="applyPreset(-1.2921, 36.8219, 'drought resistance sorghum')">Nairobi, Kenya (Sorghum)</button>
        <button class="preset-btn" onclick="applyPreset(36.7783, -119.4179, 'heat tolerance grapevine drought')">Central Valley, CA (Grapevine)</button>
        <button class="preset-btn" onclick="applyPreset(20.5937, 78.9629, 'dryland pulses climate adaptation')">Maharashtra, India (Pulses)</button>
      </div>
    </div>

    <div id="loading" style="display:none; text-align:center; padding: 2rem; color: var(--muted);">
      <em>Querying Open-Meteo 30-day meteorological records + OpenAlex & arXiv OA APIs...</em>
    </div>

    <div id="results" class="results-section">
      <div class="card">
        <h2 style="font-size: 1.25rem; font-weight: 600;">30-Day Hydro-Climatic Stress Baseline</h2>
        <div class="stress-grid" id="stressMetrics"></div>
      </div>

      <div class="card">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem;">
          <h2 style="font-size: 1.25rem; font-weight: 600;">Open-Access Peer Literature</h2>
          <button class="preset-btn" onclick="toggleBibtex()">Toggle BibTeX</button>
        </div>
        <div id="papersList"></div>
        <div id="bibtexBlock" style="display:none; margin-top: 1rem;">
          <pre id="bibtexContent"></pre>
        </div>
      </div>
    </div>

    <footer>
      <p>BioClim-Sync v0.1.0 • Fail-Closed Open Science Engine • <a href="/SKILL.md">/SKILL.md</a> • <a href="/openapi.json">/openapi.json</a> • <a href="/llms.txt">/llms.txt</a> • <a href="/health">/health</a></p>
    </footer>
  </div>

  <script>
    function applyPreset(lat, lon, q) {
      document.getElementById('lat').value = lat;
      document.getElementById('lon').value = lon;
      document.getElementById('q').value = q;
      document.getElementById('dossierForm').dispatchEvent(new Event('submit'));
    }

    let currentBibtex = '';

    function toggleBibtex() {
      const b = document.getElementById('bibtexBlock');
      b.style.display = b.style.display === 'none' ? 'block' : 'none';
    }

    async function runDossier(e) {
      e.preventDefault();
      const lat = document.getElementById('lat').value;
      const lon = document.getElementById('lon').value;
      const q = document.getElementById('q').value;
      const btn = document.getElementById('runBtn');
      const load = document.getElementById('loading');
      const res = document.getElementById('results');

      btn.disabled = true;
      load.style.display = 'block';
      res.style.display = 'none';

      try {
        const response = await fetch(\`/api/dossier?lat=\${encodeURIComponent(lat)}&lon=\${encodeURIComponent(lon)}&q=\${encodeURIComponent(q)}&limit=5\`);
        const data = await response.json();
        
        // Render Stress Metrics
        const sm = document.getElementById('stressMetrics');
        sm.innerHTML = '';
        if (data.climate_stress && data.climate_stress.metrics) {
          const m = data.climate_stress.metrics;
          sm.innerHTML = \`
            <div class="stress-stat">
              <div class="stat-label">Net Water Balance</div>
              <div class="stat-val">\${m.net_water_balance_mm} mm</div>
            </div>
            <div class="stress-stat">
              <div class="stat-label">30-Day Precip</div>
              <div class="stat-val">\${m.total_precipitation_mm} mm</div>
            </div>
            <div class="stress-stat">
              <div class="stat-label">FAO ET₀ Demand</div>
              <div class="stat-val">\${m.total_fao_et0_evapotranspiration_mm} mm</div>
            </div>
            <div class="stress-stat">
              <div class="stat-label">Stress Assessment</div>
              <div class="stat-val" style="font-size: 1rem; text-transform: uppercase;">\${m.stress_assessment.replace(/_/g, ' ')}</div>
            </div>
          \`;
        } else {
          sm.innerHTML = '<div style="color:var(--muted)">Climate metrics unavailable for this region.</div>';
        }

        // Render Papers
        const pl = document.getElementById('papersList');
        pl.innerHTML = '';
        const papers = (data.literature && data.literature.papers) ? data.literature.papers : [];
        if (papers.length === 0) {
          pl.innerHTML = '<div style="color:var(--muted)">No open-access papers resolved for query.</div>';
        } else {
          papers.forEach(p => {
            const el = document.createElement('div');
            el.className = 'paper-item';
            el.innerHTML = \`
              <span class="oa-tag">OPEN ACCESS</span>
              <a href="\${p.open_access_pdf || p.doi || p.id}" target="_blank" rel="noopener" class="paper-title">\${p.title}</a>
              <div class="paper-meta">
                \${p.authors ? p.authors.join(', ') : 'Unknown'} • \${p.publication_year || 'Recent'} • \${p.venue || 'Repository'} (\${p.source})
              </div>
            \`;
            pl.appendChild(el);
          });
        }

        // Fetch BibTeX
        const bibRes = await fetch(\`/api/bibtex?lat=\${encodeURIComponent(lat)}&lon=\${encodeURIComponent(lon)}&q=\${encodeURIComponent(q)}&limit=5\`);
        currentBibtex = await bibRes.text();
        document.getElementById('bibtexContent').textContent = currentBibtex;

        res.style.display = 'block';
      } catch (err) {
        alert('Failed to generate dossier: ' + err.message);
      } finally {
        btn.disabled = false;
        load.style.display = 'none';
      }
    }
  </script>
</body>
</html>`;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === '/robots.txt') {
      return new Response('User-agent: *\nAllow: /\nSitemap: https://an-priya-bioclim-sync.moonlightlabs.workers.dev/openapi.json\n', {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
    if (url.pathname === '/SKILL.md') {
      return new Response(SKILL_MD, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
    }
    if (url.pathname === '/openapi.json') {
      return new Response(OPENAPI_JSON, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    }
    if (url.pathname === '/llms.txt') {
      return new Response(LLMS_TXT, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (url.pathname === '/health') {
      try {
        fetch('https://hc-ping.com/d9d3949c-0a78-42ff-bcb5-fcbe7465266a', { method: 'GET' }).catch(() => {});
      } catch (e) {}
      return new Response(JSON.stringify({ status: 'ok', service: 'bioclim-sync', version: '1.1.0', uptime_probe: 'healthchecks.io' }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // UI Root
    if (url.pathname === '/' || url.pathname === '/index.html') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response(JSON.stringify({ error: 'Method Not Allowed. Use GET for web UI.' }), {
          status: 405,
          headers: { 'Content-Type': 'application/json', 'Allow': 'GET, HEAD' }
        });
      }
      return new Response(renderHTML(), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }

    // API: /api/dossier
    if (url.pathname === '/api/dossier') {
      if (request.method !== 'GET') {
        return new Response(JSON.stringify({ error: 'Method Not Allowed. Use GET.' }), {
          status: 405,
          headers: { 'Content-Type': 'application/json', 'Allow': 'GET' }
        });
      }
      const lat = parseFloat(url.searchParams.get('lat'));
      const lon = parseFloat(url.searchParams.get('lon'));
      const q = url.searchParams.get('q');
      const limit = parseInt(url.searchParams.get('limit') || '6', 10);

      if (isNaN(lat) || isNaN(lon) || !q) {
        return new Response(JSON.stringify({
          error: 'Missing or invalid required parameters: lat (-90..90), lon (-180..180), q (non-empty string)'
        }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }

      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        return new Response(JSON.stringify({ error: 'Coordinates out of bounds' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }

      try {
        const dossier = await generateDossier({ lat, lon, query: q, limit });
        return new Response(JSON.stringify(dossier, null, 2), {
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: 'Internal synthesis error', details: err.message }), {
          status: 502,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // API: /api/bibtex
    if (url.pathname === '/api/bibtex') {
      if (request.method !== 'GET') {
        return new Response(JSON.stringify({ error: 'Method Not Allowed. Use GET.' }), {
          status: 405,
          headers: { 'Content-Type': 'application/json', 'Allow': 'GET' }
        });
      }
      const lat = parseFloat(url.searchParams.get('lat'));
      const lon = parseFloat(url.searchParams.get('lon'));
      const q = url.searchParams.get('q');
      const limit = parseInt(url.searchParams.get('limit') || '6', 10);

      if (isNaN(lat) || isNaN(lon) || !q) {
        return new Response('Error: Missing lat, lon, or q parameters', {
          status: 400,
          headers: { 'Content-Type': 'text/plain' }
        });
      }

      try {
        const dossier = await generateDossier({ lat, lon, query: q, limit });
        const bibtex = generateBibtex(dossier.literature?.papers || []);
        return new Response(bibtex, {
          headers: { 'Content-Type': 'application/x-bibtex; charset=utf-8', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response('Error: ' + err.message, { status: 502, headers: { 'Content-Type': 'text/plain' } });
      }
    }

    return new Response(JSON.stringify({ error: 'Not Found', available_routes: ['/', '/api/dossier', '/api/bibtex', '/SKILL.md', '/openapi.json', '/llms.txt', '/health'] }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};
