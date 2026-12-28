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

  const [climateResult, openalexResult, arxivResult] = await Promise.allSettled([
    getClimateStress(lat, lon),
    getOpenAlexPapers(query, limit),
    getArxivPapers(query, limit)
  ]);

  let climate = null;
  if (climateResult.status === 'fulfilled') {
    climate = climateResult.value;
    sourcesStatus.climate = 'ok';
  } else {
    sourcesStatus.climate = `error: ${climateResult.reason?.message || 'failed'}`;
  }

  let allPapers = [];
  if (openalexResult.status === 'fulfilled') {
    allPapers = allPapers.concat(openalexResult.value);
    sourcesStatus.openalex = 'ok';
  } else {
    sourcesStatus.openalex = `error: ${openalexResult.reason?.message || 'failed'}`;
  }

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
