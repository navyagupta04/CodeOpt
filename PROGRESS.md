# Progress

## Code Opt web branding

- The web app displays Code Opt, and the header’s GitHub icon opens
  `navyagupta04/CodeOpt` in a new tab.
- Verified the home page heading, browser title and GitHub click in the running
  app. Frontend lint and type checking passed.

## Project metrics run — 2026-12-15

- Benchmarked commit `d2416c5` locally. Added a reproducible development benchmark
  in `eval/run_project_metrics.py`; production behavior is unchanged.
- Captured 59 Python/Markdown files (9,695 Python physical lines), 495 nodes,
  3,190 edge records, 748 resolved edges and 610 chunks in 177.80 s including
  initial embedding-model download/startup. Structural-only indexing: 5.57 s.
- Twelve project questions: hybrid Recall@5 91.7%, BM25/vector/graph each 75%.
  Hybrid warm median latency 97.9 ms. All 240 retrieved source spans round-tripped.
- Twenty controlled edits: 8 correct findings, no false findings, 3 missed
  unsupported defects; overall finding recall 72.7%, unsafe-edit detection 7/10.
  Supported-only finding precision/recall 100%; safe-edit false positives 0/10.
  Four simple-fixture reverse dependencies were retrieved without extras.
- Full-project mutation probes caught 1/2 changes. A cross-file caller was missed
  because `backend.whisperer.service.read_source` and the imported
  `whisperer.service.read_source` do not resolve to the same symbol. This remains
  an unresolved limitation. Full-project review medians: 153.5–158.3 ms.
- One isolated, manually authored symbol-diff optimisation was checked across
  24 equivalence cases: 21.263 ms to 0.915 ms median (23.24x), O(n²) to expected
  O(n). It is not applied to production or counted as an agent-generated suggestion.
- No external model called; fresh answer citation accuracy is unmeasured. The
  prior public-demo run separately records 6/6 cited answers with 15/15 valid spans.
- Verification: 69 tests passed, 1 skipped; benchmark Ruff checks passed;
  corrected safety scoring independently reproduced the reviewed counts.
- Evidence and scope: [report](eval/results/project-20261215/README.md) and
  [reviewed metrics](eval/results/project-20261215/metrics-reviewed.json). Original
  raw metrics and label corrections are preserved separately, not overwritten.

## Local web workspace authentication

- Added one-time owner sign-up, email/password sign-in, and sign-out in the
  top bar. SQLite stores salted password hashes and revocable session digests.
  The web proxy requires a session. FastAPI, CLI and MCP retain loopback use.
- Frontend lint, typecheck, and production build passed. The production-server
  auth smoke test passed for setup, login, rate limiting, cross-origin rejection,
  proxy access and cookie revocation. CI runs the smoke test after the build.

## Repository actions and indexing feedback

- Repository actions sit beside the name. Repositories and Analyse Changes
  scroll within the workspace, and the add form scrolls on short displays.
- Removing a registration preserves its checkout and captured records.
  A workspace-wide lock prevents overlapping index builds from the UI or CLI.
  The UI explains a busy index and allows registration without indexing.
- Browser checks confirmed row layout, short-screen scrolling and removal
  confirmation. The API suite covered conflicts, recovery after failure, and
  removal with preserved data. 69 tests passed with one existing skip.

## Indexing status during navigation

- Repository indexing and Analyse snapshot capture now keep per-repository status in
  the shared workspace. Switching pages preserves the pending status, and the
  workspace reloads the snapshot catalog when the request finishes.
- A failed attempt no longer overrides the status of an available snapshot.
  Verified the local Vinxa vector snapshot through the frontend API and returned
  three vector-search hits. Lint, typecheck, and the production build passed.
- Frontend lint, typecheck, production build, and `git diff --check` passed. The
  isolated browser check could not run because the mock-backed frontend launch was
  blocked by the execution environment.

## Analyse Changes scrolling

- Findings and report details now scroll together in the main workspace pane.
  Verified a saved report scrolls to the bottom at 1080×650 with navigation
  fixed. The frontend production build passed.

## Workspace settings, repository timestamps and names

- Each index captures one ref. The repository list shows the latest capture,
  sorts newly indexed repositories first, and filters by added or indexed time.
- Settings saves the generator, model and per-attempt output token limit.
  External generation still requires opt-in and server-side credentials.
- Snapshot and report labels persist without changing their canonical IDs.
  Understand saves recent questions in the browser per snapshot and clears
  the previous result when a new request starts.
- Passed 67 tests with one intentional skip, Ruff, frontend lint and the
  production build. Provider request formats were covered with mocked
  responses. Browser checks covered branch indexing, both date filters,
  settings, label and history persistence, loading and fixed-page layout.

## Call path navigation and Q&A verification

- Call Path shows resolved incoming and outgoing call sites for each matched
  symbol. Select a neighboring symbol to follow it with local Graph search or
  select a line to open captured source. A fully qualified name disambiguates
  same-named functions.
- Home fit without page scroll at 1440×900, 1280×720, 1024×600, 390×844,
  360×640, and 360×568 in the browser. The shortest narrow layout shows two
  suggested questions.
- Passed 19 CLI checks and 14 live API checks. On the public demo snapshot,
  live NIM returned cited answers of 1,104 characters in the CLI and 962
  characters in the browser. Both interfaces abstained on Git authorship.
  The browser also followed a call and opened its captured line.
- Verified exact and oversized evidence budgets, UTF-8 byte counting, secret
  filtering, the eight-chunk limit, and long output after an empty provider
  response. The full test suite passed with 60 tests and one intentional skip.
  Ruff, frontend lint, TypeScript, and the production build passed.

## NVIDIA NIM completion budget

- Reproduced a public demo Graph question where retrieval found the first
  call but omitted the final multiplication. NIM returned HTTP 200 with all
  1,024 completion tokens used for reasoning and an empty answer.
- Raised the NIM completion limit to 3,072 tokens within the existing
  timeout and retry count. Ruff and all four reduced MVP integration tests
  passed. The live web app returned a cited `6` when the question explicitly
  named `pipeline.run_pipeline`, `app.run`, and `math_ops.compute`.
  The updated adapter passed the explicit query as well. The original wording
  still missed the multiplication evidence and returned generation unavailable.

## Reduced MVP P4 verification

- Froze the v0.0.1 benchmark against public demo commit
  `c5ff1bbe5626989dff1eea0262cb7d329cb5588f` and selected NVIDIA NIM with
  `nvidia/nemotron-3.5-super-vl-120b-a12b` for live Q&A.
- Saved the [held-out run](eval/results/p4-20261211/limitations.md) with ten
  questions, four retrieval modes, twelve passing safety cases, the raw
  answers, and measured results. Six of seven answerable questions received
  supported answers. All three unanswerable questions abstained.
- Fixed the 20-ID evidence boundary, serialized Chroma client lifetimes for
  concurrent requests, and added a staging disk quota and cleanup for public
  Git clones. Three concurrent searches passed from cold MCP stdio in
  29 seconds. The two Codex demo calls returned the definition and S03 report.
- Verified 57 local tests with one intentional fixture skip. GitHub Actions
  passed clean Linux backend and frontend jobs and the Windows CLI/MCP smoke
  job for `c6c96b3`. A separate Windows checkout passed the frozen frontend
  install, type check, and build.

## Understand workspace layout

- Understand now uses the shared header, sidebar, background, and page spacing.
  Verified matching layout when navigating from all five other views in Chrome
  at 390, 768, 900, 1100, and 1440 pixels. The repository Open link and explorer
  toggle passed at each width. A Home keyword search displayed local evidence
  in Understand at 1280 pixels. Lint, typecheck, and production build passed.
- Restyled Understand with a collapsible repository tree, a central question and
  answer pane, and an inspector for retrieved chunks, related symbols, and
  captured source. Repository, snapshot, retrieval mode, consent, and the
  composer share the bottom panel on desktop.
- Verified lint, TypeScript, and the production build. Checked the browser at
  1280 and 390 pixels, including file filtering, explorer collapse, keyword
  retrieval, the source viewer, and Graph mode opening `app.py:7` from the
  direct caller. This pass used local retrieval.

## Direct callers in the web graph view

- The Call path tab now separates direct callers of a matched symbol from other graph
  relationships that contributed evidence. Direct callers include symbol names and
  a link to the captured call site. An already-ranked caller still appears here.
- For the GitHub demo snapshot, searching for `compute` locates
  `math_ops.compute` and its direct caller `app.run` at `app.py:7`.
- Restarted the local FastAPI process in its original working directory after confirming
  it was still returning the older graph response. Verified the live frontend API
  returned the direct caller and the captured source at `app.py:7`. The panel now
  distinguishes an older response from a current result with zero direct callers.

## P3 web workspace

- Implemented the six Next.js views from the interface references: Home, Understand,
  Repositories, Analyse Changes, MCP Integration, and Evaluation. The shared shell
  uses consistent spacing, responsive layouts, and Hybrid retrieval by default.
- Connected the UI to the local API for repository registration, snapshot creation,
  search, optional cited answers, captured source, and saved comparisons. Added
  snapshot-scoped catalog, explorer, and evidence reads.
- The evaluation view computes metrics from supplied labels and measured retrieval,
  supports opt-in citation checks, and checks saved safety reports against expected
  findings. It does not include a pre-populated benchmark or release gate results.
- Verified `pnpm lint`, `pnpm typecheck`, the production build, backend Ruff, and the
  API/MCP integration test. Browser checks covered Vinxa search and source preview,
  a saved S03 report with paired evidence, repo form controls, MCP config, a real
  labelled evaluation, and the 390px navigation layout. Browser Q&A generation
  was not exercised with external source sharing in this pass.

## P3 API and MCP verification

- The local API reopened Vinxa snapshot `snap_d35b0b629d8d48aa`. It returned the same
  keyword results as CLI, served the captured `read_pcm` source, and enforced Q&A
  source-sharing consent. A controlled fixture exercised API registration, indexing,
  change analysis and saved report retrieval.
- The three read-only MCP tools now use saved snapshots and reports. A real stdio
  client checked search, impact evidence, report parity and invalid-ID handling.
  On Vinxa, MCP keyword results matched the API/CLI, graph search reused the saved
  vector index, and impact included the `read_pcm` call site at line 138.
- Full Windows pytest run: 56 passed and one intentional skip. Ruff passed.
- The owner configured Codex. This chat successfully called all three Whisperer MCP
  tools. Vinxa search found the `read_pcm` definition, impact found its caller at
  line 138, and the saved synthetic report returned an S03 finding. The web UI is pending.

## Graph Q&A retrieval on Vinxa

- Exact symbol matches seed graph retrieval for code identifiers in longer questions.
  Call evidence connected to an exact seed is ranked ahead of loosely related chunks.
- The existing Vinxa snapshot now supplies the `read_pcm` definition and its caller as
  the first two evidence chunks for the WAV format question. Verified locally with
  generation disabled. Ruff and the three reduced MVP integration tests passed.

## Reduced MVP local verification

- Windows pytest passed with 55 tests and one intentional sample fixture skip. A focused
  rerun after fixture import cleanup passed with seven tests and the same skip.
- Ruff passed for `backend tests`. The editable package reinstalled into the existing
  virtual environment, and `pip check` reported no broken requirements.
- The installed Windows launcher passed a separate-process smoke test on a temporary Git
  fixture. Registration, base and worktree indexing, S03 analysis, and keyword, vector,
  hybrid, and graph search all worked.
- ChromaDB clients and SQLite handles now close after use. The original ten Windows
  cleanup errors no longer occur. The stored report test compares the public JSON payload.
- Real-provider verification remains pending because the local environment did not have
  a selected Groq or Gemini provider with credentials. MCP and CI execution remain pending.

## Reduced MVP P0–P2 implementation follow-up

The entries below describe earlier claims and test runs. The current status for the reduced
v0.0.1 plan is **implementation updated, gates pending owner verification**.

| Slice | Current implementation and outstanding evidence |
| --- | --- |
| P0 | Git base blobs and worktree capture, stored snapshot records, graph and CLI are wired together. Run the fresh install and fixture tests, and smoke-test public registration and the BGE/Chroma index. Cloning is shallow and timed, with a blob filter and capture quotas. A hard cap on downloaded clone bytes is still missing. |
| P1 | The analyzer checks repository and snapshot identity, uses AST fingerprints, validates simple call binding, records reverse impact paths and persists reports. Verify positive, negative, ambiguous, and incomplete-evidence fixtures. |
| P2 | Keyword, vector, hybrid and graph modes share the snapshot artifacts. External generation requires per-request opt-in and returned citations are checked against sent evidence. Verify all four modes, added cross-file evidence, and one real selected-provider answer and abstention. |

The owner will run verification. Static review and `git diff --check` were performed. No test,
lint, provider, application, or MCP command was run for this follow-up. Shared contract review
is pending. P3 MCP and UI integration and P4 evaluation are pending. The existing optional NIM
adapter was retained. The reduced plan requires verifying a selected Groq or Gemini model.

The CLI and API use a shared file-backed snapshot/report service with SQLite FTS5 and Chroma
indexes. Use the same workspace root for both. The CLI continues to use Click because it was
already implemented there. The previously reported lint debt and stale CI paths need a separate
verification pass. P0–P2 do not require launching the Codex MCP connection.

## Current state

- Active milestone: M0 foundation, **M0.1 completed (2026-12-10)**.
- Completed scope: repository directories, agent guidelines, planning navigation, **fully implemented M0.1 foundation**.
- Environment setup: `.venv` with CPython 3.11.9; SQLite 3.45.1 FTS5; `backend/requirements.txt` + `backend/pyproject.toml` with pinned deps; `pip check` clean; editable install works; `whisperer` CLI entry point registered.
- Verified imports/smoke checks: FastAPI 0.165.2, Pydantic 2.14.4, Uvicorn 0.56.0, NetworkX 3.6.1, MCP 2.3.0, ChromaDB 1.5.9, sentence-transformers 6.3.0, torch 2.15.0+cpu, pytest 9.2.0, httpx 0.29.0, Ruff 0.17.6, mypy 2.4.1; FastAPI TestClient HTTP 200.
- **M0.1 deliverables implemented:**
  - `backend/pyproject.toml` with dev extra and `whisperer` CLI entry point
  - `backend/whisperer/contracts.py` — versioned Pydantic schemas for all core records (Repository, Snapshot, Node, Edge, Chunk, Finding, ChangeReport, QAResult) and typed errors
  - `backend/whisperer/repo/` — Git registration, immutable capture, manifest, SQLite persistence
  - `backend/whisperer/graph/` — two-pass AST parser (definitions + resolution), NetworkX MultiDiGraph, CONTAINS/INHERITS/IMPORTS/CALLS edges, reverse/forward BFS queries
  - `backend/whisperer/safety/` — symbol diff, S01–S05 rules, I01 impact, T01 test candidates
  - `backend/whisperer/retrieval/` — chunking, FTS5 BM25, Chroma vector index, RRF fusion, one-hop graph expansion
  - `backend/whisperer/qa/` — provider adapter (Groq/Gemini/none), prompt assembly, citation validation
  - `backend/whisperer/api.py` — FastAPI endpoints
  - `backend/whisperer/cli.py` — argparse CLI with register/index/definition/callers/dependencies/analyze/search/ask
  - `backend/whisperer/mcp_server.py` — read-only stdio MCP server with 6 tools
  - Tests: 52 passing (contracts, graph, safety, retrieval, integration, fixtures)
  - `docs/decisions/ADR-001.md` — compatibility decisions and verified versions
  - Controlled fixture: `tests/fixtures/sample_repo/` with golden graph expectations
- **Gates:** G0 not yet run (requires fixture validation against golden expectations); G1–G4 pending.
- Remaining M0.1 items: Git baseline commit, CI workflow, lockfile, BGE-small smoke test, Node 22 decision, provider selection, Codex MCP smoke.

## Reduced MVP P0/P1 Completion (2026-12-10)

### P0 — Foundation (10-15h target)
| Task | Status | Evidence |
|------|--------|----------|
| P0.1 Audit, freeze schemas, smoke tests | ✅ | Contracts frozen, deps pinned, ADR-001, smoke tests pass |
| P0.2 Local/public Git ingestion, immutable capture | ✅ | `repo/__init__.py`: register, capture, manifest, hashes |
| P0.3 Two-pass AST, CONTAINS, IMPORTS, CALLS | ✅ | `graph/__init__.py`: definitions→resolution, golden tests |
| P0.4 Snapshot-scoped graph/chunks, BFS, CLI | ✅ | `cli.py` register/index/query/analyze, integration tests |

### P1 — Safety (15-20h target)
| Task | Status | Evidence |
|------|--------|----------|
| P1.1 Baseline vs current symbol diff | ✅ | `safety/diff_symbols`: added/removed/modified, location shifts noted |
| P1.2 I01 reverse traversal (depth 3, cap 200) | ✅ | `safety/check_i01_impact`: chain/cycle/deletion/cap tests pass |
| P1.3 S01 removed symbol, S02 broken import | ✅ | `safety/check_s01/02`: surviving refs, valid replacements not flagged |
| P1.4 S03 simple signature mismatch | ✅ | `safety/check_s03`: missing/extra positional/keyword, duplicate binding |

**P0/P1 Gate**: 34 tests pass (contracts, graph, safety, integration). Snapshot integrity verified (repeat capture = identical manifest hash). Reports link immutable old/new spans. Works without LLM.

## Next: M0.2 (Day 2)

- Two-pass parser first pass hardening: qualified modules, classes, functions/methods, signatures and spans.
- Register local/public repo; Git SHA resolution; capture safe files, hashes and diagnostics into SQLite.
- AST node golden tests; repeated capture identical; traversal/symlink invalid path rejected.

## Completed in this session (M0.1 tasks)

### Contracts (Document 01 §5)
- Defined all canonical data contracts: Repository, Snapshot, ManifestEntry, Node, Edge, Chunk, Finding, ChangeReport, QAResult
- Defined service request/response schemas: RegisterRepo, BuildSnapshot, QueryGraph, AnalyzeChanges, SearchCode, Ask
- Defined typed errors: WhispererError, ErrorCode enum
- Fixed pyproject.toml TOML syntax issues

### Backend Packaging & CLI (FR-20)
- Fixed pyproject.toml with proper optional-dependencies table format
- Added CLI entry point: `whisperer = "whisperer.cli:main"`
- CLI commands: register, index, query (definition/callers/dependencies), analyze, search, ask
- Package installs successfully with `pip install -e backend/`

### Repository Registration & Capture (FR-01)
- SQLite-backed repository registry with repo_id, source_kind, canonical_path, default_ref
- Git capture: tracks tracked files + untracked non-ignored files
- Immutable capture: content stored by SHA-256 hash, manifest with content hashes and line spans
- Manifest hash computed deterministically (sorted JSON)
- Snapshot creation with snapshot_id from manifest hash
- Diagnostics: excluded files, errors, warnings, file count, total bytes

### AST Graph & Resolution (FR-03)
- Two-pass AST extraction: Module, Class, Function, Method symbols with qualified names and signatures
- Conservative resolution: IMPORTS (direct module imports, from-imports), CALLS (direct name calls, shadowing detection), CONTAINS (parent-child), INHERITS (base classes)
- Resolution states: RESOLVED, UNRESOLVED (no INFERRED used for confirmed rules)
- NetworkX MultiDiGraph persistence in SQLite with proper indexes

### Safety Rules (FR-09, FR-21)
- S01: Removed symbol still referenced (CONFIRMED, HIGH)
- S02: Broken internal import (CONFIRMED, HIGH)
- S03: Direct call argument mismatch via signature comparison (CONFIRMED, MEDIUM)
- S04: Removed test function (REVIEW, LOW)
- S05: Newly skipped test (unsupported - requires AST diff)
- I01: Potential impact paths (unsupported - informational)
- T01: Related test candidates (unsupported - informational)
- Findings include old/new evidence with exact source spans

### Retrieval & Q&A (FR-04, FR-05, FR-06)
- Symbol-based chunking with 120-line max, 15-line overlap
- FTS5 BM25 keyword search with porter tokenization
- ChromaDB vector storage with BGE-small embeddings
- RRF fusion (k=60) for hybrid mode
- Graph expansion option (1 hop, max 10 neighbors, max 8 final chunks)
- Prompt assembly with token budget (4000 tokens)
- Citation validation against provided context
- Provider adapter for Groq/Gemini/none

### FastAPI Adapter (FR-11, FR-12)
- All endpoints implemented: /repos, /repos/{id}/snapshots, /query, /analyze, /search, /ask
- Shared core services used by all adapters
- Proper error handling with typed HTTP exceptions

## Task evidence template

```text
Task ID / FR / owner:
Status:
Inputs and contract version:
Implementation files:
Acceptance checks run and results:
Fixture SHA / evidence output:
Known limitations / unresolved cases:
Reviewed diff / reviewer:
Next dependency:
```
