# Bill Bachao coach — RAG pipeline

**Live endpoint:** `POST https://vkakhpqfhugaponhgubg.supabase.co/functions/v1/coach` with body `{"question": "...", "k": 3}`

```mermaid
flowchart LR
  K[knowledge/*.md<br/>5 docs, own words + sources] --> C[chunk.py<br/>split on ## sections, max 900 chars]
  C --> X[context_lines.json<br/>1-line context per chunk]
  C --> G[graph.json<br/>18 entities, 21 relations]
  X --> L[(rag_chunks<br/>Supabase Postgres)]
  G --> L
  L --> E[embed-chunks Edge Function<br/>gte-small, 384-dim]
  Q[Question] --> H[coach Edge Function]
  H --> HS[hybrid_search<br/>HNSW vector + GIN full-text<br/>RRF k=60 + graph boost]
  HS --> A{Model key set?}
  A -- yes --> LLM[Qwen 3.8 27B answers only from sources, cites them]
  A -- no --> S[Return ranked sources only]
```

| Technique | Where |
|---|---|
| Structure-aware chunking (by `##` section, paragraph split above 900 chars) | `rag/chunk.py` → 28 chunks |
| Contextual retrieval (a one-line context written per chunk, embedded and indexed with it) | `rag/context_lines.json` (lines written by Claude at build time, reviewed by the team) |
| Vector search (gte-small embeddings, HNSW cosine index) | `supabase/functions/embed-chunks`, migration |
| Full-text search (`tsvector` generated column, GIN index) | migration |
| Hybrid fusion (reciprocal rank fusion, k = 60) | `hybrid_search()` |
| Safety-first ranking (chunks linked to a named risk, e.g. heat or an elderly member, get +0.02 per risk) | `hybrid_search(..., safety_weight)` |
| Knowledge graph (entities, relations, chunk links; boost + related topics) | `rag/graph.json`, `kg_*` tables, `related_topics()` |
| Guardrails in the answer prompt (no bill maths by the LLM, AC ≤ 27 C, fans never off, no medical advice) | `supabase/functions/coach/index.ts` |

## Retrieval test (`eval_results.json`)
15 questions (14 English, 1 Bangla), each with the chunk(s) that should come back, run against the live coach:

| Metric | Run 1 | Run 2 (after safety-first rule) |
|---|---|---|
| Correct chunk in top 3 | 15 / 15 | 15 / 15 |
| Correct chunk ranked first | 14 / 15 | 15 / 15 |
| MRR@3 | 0.967 | 1.000 |

In run 1 the elderly-member question ranked the challenge chunk above the safety rule, so we added the safety-first rule. Run 2 is therefore not an independent test, and the set is small and written by us: a sanity check, not a benchmark. A held-out set is planned for the final. Generated answers have not been tested yet: the live function runs in retrieval-only mode until a `GEMINI_API_KEY` secret is added.

## Rebuild
```bash
python rag/chunk.py                        # knowledge/*.md -> rag/chunks.json
# load rag/load.sql in the Supabase SQL editor (chunks, graph, links)
# then call embed-chunks until "remaining": 0
curl -X POST "https://<project>.supabase.co/functions/v1/embed-chunks?n=4"
```
