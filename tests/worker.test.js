import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

test('Worker handles /health', async () => {
  const req = new Request('https://bioclim.local/health');
  const res = await worker.fetch(req);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.status, 'ok');
  assert.equal(json.service, 'bioclim-sync');
});

test('Worker handles /SKILL.md, /openapi.json, and /llms.txt', async () => {
  const rSkill = await worker.fetch(new Request('https://bioclim.local/SKILL.md'));
  assert.equal(rSkill.status, 200);
  assert.match(await rSkill.text(), /name: bioclim-sync/);

  const rOpenapi = await worker.fetch(new Request('https://bioclim.local/openapi.json'));
  assert.equal(rOpenapi.status, 200);
  const openapi = await rOpenapi.json();
  assert.equal(openapi.info.title, 'BioClim-Sync API');

  const rLlms = await worker.fetch(new Request('https://bioclim.local/llms.txt'));
  assert.equal(rLlms.status, 200);
  assert.match(await rLlms.text(), /# BioClim-Sync/);
});

test('Worker validates /api/dossier input parameters', async () => {
  const badReq1 = new Request('https://bioclim.local/api/dossier');
  const res1 = await worker.fetch(badReq1);
  assert.equal(res1.status, 400);

  const badReq2 = new Request('https://bioclim.local/api/dossier?lat=999&lon=12&q=test');
  const res2 = await worker.fetch(badReq2);
  assert.equal(res2.status, 400);
});

test('Worker returns 404 for unknown route', async () => {
  const req = new Request('https://bioclim.local/unknown');
  const res = await worker.fetch(req);
  assert.equal(res.status, 404);
});

test('Worker serves editorial HTML on /', async () => {
  const req = new Request('https://bioclim.local/');
  const res = await worker.fetch(req);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'text/html; charset=utf-8');
  const html = await res.text();
  assert.match(html, /BioClim-Sync/);
  assert.match(html, /Newsreader/);
  assert.match(html, /30-Day Hydro-Climatic Stress Baseline/);
});
