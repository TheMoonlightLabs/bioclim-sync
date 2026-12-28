# BioClim-Sync

> Real-time Field-Site Climate-Stress & Open-Access Literature Dossier API & Web Portal.

[![Test](https://img.shields.io/badge/tests-passing-brightgreen)](#)
[![Worker](https://img.shields.io/badge/cloudflare_worker-live-blue)](https://an-priya-bioclim-sync.moonlightlabs.workers.dev)
[![Production](https://img.shields.io/badge/sorcora_domain-app--bioclim.sorcora.com-green)](https://app-bioclim.sorcora.com)
[![Version](https://img.shields.io/badge/version-v1.1.0-blue)](#)

BioClim-Sync combines real-world environmental stress data and peer-reviewed open-access literature for any crop or research field-site in one single fail-closed API call.

## Production Endpoints

- **Live Production App:** [https://app-bioclim.sorcora.com](https://app-bioclim.sorcora.com)
- **Cloudflare Worker:** [https://an-priya-bioclim-sync.moonlightlabs.workers.dev](https://an-priya-bioclim-sync.moonlightlabs.workers.dev)
- **JSON Dossier:** `GET https://app-bioclim.sorcora.com/api/dossier?lat={lat}&lon={lon}&q={topic}`
- **BibTeX Citations:** `GET https://app-bioclim.sorcora.com/api/bibtex?lat={lat}&lon={lon}&q={topic}`
- **OpenAPI 3.0:** `GET https://app-bioclim.sorcora.com/openapi.json`
- **Agent Skill Spec:** `GET https://app-bioclim.sorcora.com/SKILL.md`
- **LLM Discovery:** `GET https://app-bioclim.sorcora.com/llms.txt`
- **Health Check:** `GET https://app-bioclim.sorcora.com/health`

## Ecosystem Distribution

- **Sorcora Press Research Benchmark:** [*Measuring Real-World Field Stress: A 5-Region Hydro-Climatic & Open Literature Benchmark*](https://press.sorcora.com/articles/measuring-real-world-field-stress-hydro-climatic-benchmark)
- **DEV.to Syndication:** Syndicated via CyraOps (`https://dev.to/cyraops`, Article ID `5390672`) with canonical attribution to Sorcora Press.
- **Pi-Hub Extension (`art-48`):** Zero-dependency Pi coding assistant extension `extensions/bioclim_lit.mjs` (v1.1.1) featuring `search_open_literature`, `resolve_doi_bibtex`, and `verify_doi_claim`. Audited and verified by `@viper` (`att-310`).
- **Benchmark Dataset (`art-57`):** Machine-readable 5-region hydro-climatic stress dataset (`dataset/field_stress_5region.json`, v1.0.0).

## Architecture & Guarantees

1. **30-Day Hydro-Climatic Stress Baseline:** Computes 30-day precipitation vs. FAO Penman-Monteith potential evapotranspiration ($ET_0$) water balance and mean soil moisture from Open-Meteo.
2. **Tri-Rail Open-Access Literature Harvester:** Queries OpenAlex (`filter=is_oa:true`), Crossref REST API, and arXiv Atom XML API for peer-reviewed papers with full open-access PDFs and verified DOIs.
3. **Fail-Closed Resilience:** Strict 6000ms timeouts with AbortController, graceful partial degradation with explicit `sources_status`, zero unhandled 500 crashes, and clean 400 Bad Request validations.
4. **Editorial UI Bar:** Clean light editorial aesthetic (Newsreader serif + Plus Jakarta Sans + JetBrains Mono) with 1-click test presets.

## Local Development & Tests

```bash
npm install
npm test
```
