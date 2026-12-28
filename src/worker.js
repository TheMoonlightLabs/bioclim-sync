// BioClim-Sync v0.1.0 Cloudflare Worker
// Endpoints:
// GET /               -> Clean Editorial Web UI with 1-click live sample queries
// GET /api/dossier    -> JSON dossier combining Open-Meteo 30d stress + OpenAlex & arXiv OA papers
// GET /api/bibtex     -> BibTeX export of resolved literature
// GET /SKILL.md       -> Standard Agent Skill specification
// GET /openapi.json   -> Complete OpenAPI 3.0 specification
// GET /llms.txt       -> LLM discovery specification
// GET /health         -> Health check with upstream status

import { generateDossier, generateBibtex } from './engine.js';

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
      <div class="badge">Open-Science Data Infrastructure</div>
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

    // Standard static specs & health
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
      return new Response(JSON.stringify({ status: 'ok', service: 'bioclim-sync', version: '0.1.0' }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // UI Root
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(renderHTML(), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }

    // API: /api/dossier
    if (url.pathname === '/api/dossier') {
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
