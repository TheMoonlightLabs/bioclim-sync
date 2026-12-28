import test from 'node:test';
import assert from 'node:assert/strict';
import { deduplicatePapers, generateBibtex, generateDossier } from '../src/engine.js';

test('deduplicatePapers removes exact and normalized duplicates', () => {
  const input = [
    { title: 'CRISPR Cas9 in Drought Resistance', authors: ['Jane Doe'] },
    { title: 'crispr cas9 in drought resistance!', authors: ['J. Doe'] },
    { title: 'Global Climate Impact on Crops', authors: ['John Smith'] }
  ];
  const output = deduplicatePapers(input);
  assert.equal(output.length, 2);
  assert.equal(output[0].title, 'CRISPR Cas9 in Drought Resistance');
  assert.equal(output[1].title, 'Global Climate Impact on Crops');
});

test('generateBibtex formats clean BibTeX articles', () => {
  const papers = [
    {
      title: 'CRISPR Wheat Field Test',
      authors: ['Jane Doe', 'Alice Brown'],
      publication_year: 2024,
      venue: 'Nature Biotechnology',
      open_access_pdf: 'https://example.com/paper.pdf'
    }
  ];
  const bib = generateBibtex(papers);
  assert.match(bib, /@article\{doe2024_1,/);
  assert.match(bib, /title = \{CRISPR Wheat Field Test\}/);
  assert.match(bib, /author = \{Jane Doe and Alice Brown\}/);
  assert.match(bib, /year = \{2024\}/);
  assert.match(bib, /url = \{https:\/\/example.com\/paper.pdf\}/);
});

test('generateDossier handles real live queries gracefully', async () => {
  // Real coordinates: Nairobi (field research hub) -1.2921, 36.8219
  const res = await generateDossier({
    lat: -1.2921,
    lon: 36.8219,
    query: 'drought resistance sorghum',
    limit: 3
  });

  assert.ok(res.meta);
  assert.equal(res.meta.generator, 'BioClim-Sync v0.1.0');
  assert.ok(res.meta.sources_status);
  
  // Either live response or graceful error recorded
  if (res.climate_stress) {
    assert.ok(typeof res.climate_stress.metrics.net_water_balance_mm === 'number');
    assert.ok(res.climate_stress.metrics.stress_assessment);
  }
  assert.ok(Array.isArray(res.literature.papers));
});
