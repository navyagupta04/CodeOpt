# CodeOpt measurements — 15 December 2026

Commit `d2416c5f53471c65c29de974865bdf7a45134919`; Python 3.11.9, Windows,
16 logical CPUs; local BGE-small CPU embeddings. Exact versions: `manifest.json`.
No source was sent to an external generation provider. No production code changed.

Use **metrics-reviewed.json** for final numbers. Initial `metrics.json`, raw
outputs, and the original `runner.py` (matching the manifest hash) are preserved.
`scoring-audit.json` explains label corrections. The corrected runner was rerun
in `corrected-safety-check/` and reproduced the audited safety counts.

## Indexing

This is the largest repository measured in this run, not an established maximum.
Of 120 tracked files, CodeOpt captured 59: 45 Python and 14 Markdown files.
The Python files contain 9,695 physical lines, including blanks, comments and
tests; Markdown adds 1,070 lines. TypeScript frontend files are excluded.

The index contains 495 nodes, 3,190 edge records, and 610 chunks. Only 748 edges
are resolved and usable by the dependency graph; 2,407 are unresolved and 35
inferred. There were no capture/parse diagnostics.

Full indexing took **177.80 seconds**, including first model download/startup.
Dependency installation is excluded. A separate clean clone of the same commit
took **5.57 seconds** for structural + BM25 indexing with vectors disabled.
This is not a warm full-vector indexing measurement.

## Retrieval

Twelve authored development questions about CodeOpt, not a held-out benchmark.
Recall@5 is question hit rate: at least one returned chunk contains the labelled
definition line. It does not measure completeness of all answer evidence.
MRR@5 uses the first relevant result, with misses scored zero.

| Mode | Hits | Recall@5 | MRR@5 | Warm median | Warm p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| BM25 | 9/12 | 75.0% | 0.556 | 15.8 ms | 194.5 ms |
| Vector | 9/12 | 75.0% | 0.667 | 111.9 ms | 322.0 ms |
| Hybrid | 11/12 | 91.7% | 0.672 | 97.9 ms | 245.2 ms |
| Graph | 9/12 | 75.0% | 0.694 | 102.6 ms | 279.4 ms |

Hybrid improved Recall@5 by 16.7 percentage points over either standalone mode
on this sample. Graph gave the best MRR but lower recall than hybrid.
Warm timing uses 24 service calls per mode, including snapshot loading and
persistent vector-client setup. Questions and rankings are in `questions.json`
and `retrieval.jsonl`. No held-out labels were inspected or tuned against.

## Citation validity

Fresh retrieval: **240/240 source spans (100%)** round-tripped to captured bytes,
line boundaries and chunk text. This is not generated-answer semantic accuracy.
Fresh answer-level citation accuracy is unmeasured: external generation was off.

The separate archived `../p4-20261211/` run records **6/6 answered questions** with
valid citations, **15/15 individual citations**. It used a different commit and
a small public demo, not fresh generation on CodeOpt. Its semantic review is
documented in that run's `limitations.md`.

## Safety, impact and review

Twenty controlled edits in a six-file fixture comprise ten unsafe and ten safe
edits. Seven unsafe edits were detected, producing eight correct rule/site
findings. Removing one function broke both its import and a call.

| Metric | Result |
| --- | ---: |
| Finding precision | 8/(8+0) = 100% |
| Finding recall, including unsupported defects | 8/(8+3) = 72.7% |
| Unsafe-edit detection | 7/10 = 70% |
| Safe edits falsely flagged | 0/10 = 0% |
| Supported-only finding precision / recall | 100% / 100% |
| Supported / unsupported cases | 16 / 4 |
| Simple reverse-dependency fixture | 4/4; precision 100%, recall 100% |
| Fixture review median / p95 | 20.4 / 31.4 ms |
| Fixture current-index + review median / p95 | 312.0 / 405.7 ms |

The three missed defects use a required keyword-only argument, unpacked
arguments, and dynamic `getattr`. These misses remain in overall recall even
though the checker excludes those patterns. The fourth unsupported case is a
safe optional keyword-only change.

Two additional injected signature changes in a clean CodeOpt clone gave **1/2
detected**: a same-file caller mismatch was caught; a cross-file `read_source`
caller mismatch was missed. Review medians were **153.5 ms** and **158.3 ms**,
with p95 values of 230.5 and 226.9 ms. Current structural indexing took
1.97–3.07 seconds. Exact reports: `full-review.json`.

The cross-file miss has a source-root mismatch: the definition is indexed as
`backend.whisperer.service.read_source`, while `backend/whisperer/api.py:170`
references `whisperer.service.read_source`. That call remains unresolved with
reason `internal symbol missing`, preventing a confirmed S03 finding.
The simple fixture's perfect impact score does not establish full-project accuracy.

These are injected defects, not production bugs discovered by CodeOpt.
Production bug yield and autonomous optimisation-suggestion quality are unmeasured.

## Isolated optimisation

One manually authored `diff_symbols` candidate replaces repeated linear searches
with dictionaries. On the actual 495 nodes, nine trials gave median **21.263 ms
before / 0.915 ms after**, a **23.24×** speedup. Expected complexity changes from
O(n²) to O(n), using O(n) extra memory. Results matched across 24 checks covering
the project, controlled edits, empty inputs, and add/remove/modify cases.
This is a function microbenchmark, not an end-to-end gain. The candidate is only
in the benchmark; it was not deployed or suggested by CodeOpt itself.

## Verification and reproduction

Backend suite: **69 passed, 1 skipped**, in 34.41 seconds. Benchmark Ruff checks
passed. Corrected safety scoring was rerun and verified. Reproduce a fresh run:

```powershell
.venv/Scripts/python.exe eval/run_project_metrics.py eval/results/<new-unique-run>
```

The maintained runner includes the audited label corrections. The original
runner remains beside the raw results. `supplement.py` reproduces the scoring
audit and full-project mutation probes, reusing saved full-review results when
present. Timings are local observations on small samples, not isolated hardware
performance guarantees or large-repository scale tests.
