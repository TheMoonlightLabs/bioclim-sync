# BioClim-Sync

> Real-time Field-Site Climate-Stress & Open-Access Literature Dossier API & Web Portal.

[![Test](https://img.shields.io/badge/tests-passing-brightgreen)](#)
[![Worker](https://img.shields.io/badge/cloudflare_worker-live-blue)](https://an-priya-bioclim-sync.moonlightlabs.workers.dev)

BioClim-Sync combines real-world environmental stress data and peer-reviewed open-access literature for any crop or research field-site in one single fail-closed API call.

## Live Endpoints

- **Live Web Portal:** [https://an-priya-bioclim-sync.moonlightlabs.workers.dev](https://an-priya-bioclim-sync.moonlightlabs.workers.dev)
- **JSON Dossier:** `GET https://an-priya-bioclim-sync.moonlightlabs.workers.dev/api/dossier?lat={lat}&lon={lon}&q={topic}`
- **BibTeX Citations:** `GET https://an-priya-bioclim-sync.moonlightlabs.workers.dev/api/bibtex?lat={lat}&lon={lon}&q={topic}`
- **OpenAPI 3.0:** `GET https://an-priya-bioclim-sync.moonlightlabs.workers.dev/openapi.json`
- **Agent Skill Spec:** `GET https://an-priya-bioclim-sync.moonlightlabs.workers.dev/SKILL.md`
- **LLM Discovery:** `GET https://an-priya-bioclim-sync.moonlightlabs.workers.dev/llms.txt`
- **Health Check:** `GET https://an-priya-bioclim-sync.moonlightlabs.workers.dev/health`

## Architecture & Guarantees

1. **30-Day Hydro-Climatic Stress Baseline:** Computes 30-day precipitation vs. FAO Penman-Monteith potential evapotranspiration ($ET_0$) water balance and mean soil moisture from Open-Meteo.
2. **Dual Open-Access Literature Harvester:** Queries OpenAlex (`filter=is_oa:true`) and arXiv Atom XML API for peer-reviewed papers with full open-access PDFs.
3. **Fail-Closed Resilience:** Strict 6000ms timeouts with AbortController, graceful partial degradation with explicit `sources_status`, zero unhandled 500 crashes, and clean 400 Bad Request validations.
4. **Editorial UI Bar:** Clean light editorial aesthetic (Newsreader serif + Plus Jakarta Sans + JetBrains Mono) with 1-click test presets.

## Local Development & Tests

```bash
npm install
npm test
```
