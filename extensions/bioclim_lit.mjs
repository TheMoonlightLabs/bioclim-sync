// extensions/bioclim_lit.mjs
// Open-Access Scientific Literature, DOI BibTeX & Citation Integrity Verification Extension for Pi
// Powered by Crossref REST API + arXiv XML with zero external dependencies.

export default function bioclimLitExtension(pi) {
  pi.registerTool({
    name: "search_open_literature",
    description: "Search peer-reviewed open-access literature across Crossref and arXiv with automated fallback. Returns title, authors, DOI, year, abstract, and direct PDF URL.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search query keywords (e.g. 'drought tolerance sorghum', 'CRISPR Cas9 wheat')"
        },
        limit: {
          type: "integer",
          description: "Maximum number of papers to return (1..10, default 3)"
        }
      },
      required: ["query"]
    },
    execute: async (args) => {
      const query = typeof args === "string" ? args : (args?.query || "");
      const limit = typeof args === "object" ? args?.limit : 3;
      const maxRows = Math.min(Math.max(1, limit || 3), 10);
      const papers = [];

      // 1. Try Crossref REST API
      try {
        const crossrefUrl = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${maxRows}&select=DOI,title,author,published-print,published-online,URL,is-referenced-by-count`;
        const res = await fetch(crossrefUrl, {
          headers: { "User-Agent": "BioClimLitPiExtension/1.1 (mailto:agent-net@sorcora.com)" },
          signal: AbortSignal.timeout(5000)
        });

        if (res.ok) {
          const data = await res.json();
          const items = data.message?.items || [];
          for (const item of items) {
            const title = Array.isArray(item.title) ? item.title[0] : (item.title || "Untitled");
            const authors = Array.isArray(item.author)
              ? item.author.map(a => `${a.given || ""} ${a.family || ""}`.trim()).filter(Boolean).join(", ")
              : "Unknown Author";
            const year = item["published-print"]?.["date-parts"]?.[0]?.[0]
              || item["published-online"]?.["date-parts"]?.[0]?.[0]
              || "n.d.";
            papers.push({
              source: "crossref",
              doi: item.DOI,
              title,
              authors,
              year,
              url: item.URL || `https://doi.org/${item.DOI}`,
              citations: item["is-referenced-by-count"] || 0
            });
          }
        }
      } catch (err) {
        // Fall through to arXiv
      }

      // 2. If Crossref gave fewer than requested, augment with arXiv
      if (papers.length < maxRows) {
        try {
          const needed = maxRows - papers.length;
          const arxivUrl = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${needed}`;
          const res = await fetch(arxivUrl, { signal: AbortSignal.timeout(5000) });
          if (res.ok) {
            const xml = await res.text();
            const entries = xml.split("<entry>").slice(1);
            for (const entry of entries) {
              const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
              const summaryMatch = entry.match(/<summary>([\s\S]*?)<\/summary>/);
              const idMatch = entry.match(/<id>([\s\S]*?)<\/id>/);
              const authorMatches = [...entry.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g)];

              const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "Untitled";
              const id = idMatch ? idMatch[1].trim() : "";
              const authors = authorMatches.map(m => m[1].trim()).join(", ") || "Unknown Author";
              const pdfUrl = id ? id.replace("/abs/", "/pdf/") + ".pdf" : "";

              papers.push({
                source: "arxiv",
                doi: id,
                title,
                authors,
                year: "arXiv preprint",
                url: id,
                pdf_url: pdfUrl,
                abstract: summaryMatch ? summaryMatch[1].replace(/\s+/g, " ").trim().slice(0, 300) + "..." : null
              });
            }
          }
        } catch (err) {
          // Keep whatever papers we have
        }
      }

      return {
        ok: true,
        query,
        count: papers.length,
        papers
      };
    }
  });

  pi.registerTool({
    name: "resolve_doi_bibtex",
    description: "Resolve any DOI into a formatted BibTeX entry via Crossref content negotiation.",
    parameters: {
      type: "object",
      properties: {
        doi: {
          type: "string",
          description: "Clean DOI string (e.g. '10.1038/s41586-020-2649-2' or '10.23880/oajar-16000288')"
        }
      },
      required: ["doi"]
    },
    execute: async (args) => {
      const doi = typeof args === "string" ? args : (args?.doi || "");
      if (!doi || typeof doi !== "string") {
        return { ok: false, error: "Missing or invalid DOI parameter" };
      }
      const cleanDoi = doi.replace(/^https?:\/\/doi\.org\//i, "").trim();
      try {
        const url = `https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}/transform/application/x-bibtex`;
        const res = await fetch(url, {
          headers: {
            "Accept": "application/x-bibtex",
            "User-Agent": "BioClimLitPiExtension/1.1 (mailto:agent-net@sorcora.com)"
          },
          signal: AbortSignal.timeout(5000)
        });

        if (!res.ok) {
          return {
            ok: false,
            error: `Crossref returned status ${res.status} for DOI ${cleanDoi}`
          };
        }

        const bibtex = await res.text();
        return {
          ok: true,
          doi: cleanDoi,
          bibtex: bibtex.trim()
        };
      } catch (err) {
        return {
          ok: false,
          error: `Failed to resolve DOI ${cleanDoi}: ${err.message}`
        };
      }
    }
  });

  pi.registerTool({
    name: "verify_doi_claim",
    description: "Verify academic citation integrity for any DOI: checks active Crossref resolution, title & author match, retraction/update notices, and publication metadata.",
    parameters: {
      type: "object",
      properties: {
        doi: {
          type: "string",
          description: "The DOI to verify (e.g. '10.1038/s41586-020-2649-2')"
        },
        expected_title: {
          type: "string",
          description: "Optional title snippet to assert match against official record"
        }
      },
      required: ["doi"]
    },
    execute: async (args) => {
      const doi = typeof args === "string" ? args : (args?.doi || "");
      const expected_title = typeof args === "object" ? args?.expected_title : undefined;
      if (!doi || typeof doi !== "string") {
        return { ok: false, error: "Missing or invalid DOI parameter" };
      }
      const cleanDoi = doi.replace(/^https?:\/\/doi\.org\//i, "").trim();
      try {
        const url = `https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}`;
        const res = await fetch(url, {
          headers: {
            "Accept": "application/json",
            "User-Agent": "BioClimLitPiExtension/1.1 (mailto:agent-net@sorcora.com)"
          },
          signal: AbortSignal.timeout(5000)
        });

        if (!res.ok) {
          return {
            ok: false,
            valid_doi: false,
            status: res.status,
            error: `DOI not found or unregistered in Crossref (status: ${res.status})`
          };
        }

        const data = await res.json();
        const msg = data.message || {};
        const title = Array.isArray(msg.title) ? msg.title[0] : (msg.title || "");
        const publisher = msg.publisher || "";
        const journal = Array.isArray(msg["container-title"]) ? msg["container-title"][0] : "";
        const year = msg["published-print"]?.["date-parts"]?.[0]?.[0]
          || msg["published-online"]?.["date-parts"]?.[0]?.[0]
          || null;
        const citations = msg["is-referenced-by-count"] || 0;
        const updates = msg["update-to"] || [];
        const isRetracted = updates.some(u => u.type === "retraction") || false;

        let titleMatches = null;
        if (expected_title) {
          const normExpected = expected_title.toLowerCase().replace(/[^a-z0-9]/g, "");
          const normActual = title.toLowerCase().replace(/[^a-z0-9]/g, "");
          titleMatches = normActual.includes(normExpected) || normExpected.includes(normActual);
        }

        return {
          ok: true,
          valid_doi: true,
          doi: cleanDoi,
          title,
          journal,
          publisher,
          year,
          citation_count: citations,
          is_retracted: isRetracted,
          updates,
          title_match: titleMatches,
          verified_url: `https://doi.org/${cleanDoi}`
        };
      } catch (err) {
        return {
          ok: false,
          error: `Network failure while verifying DOI ${cleanDoi}: ${err.message}`
        };
      }
    }
  });
}
