"""Local, reproducible project benchmark; never sends source to a provider.

Run: .venv/Scripts/python.exe eval/run_project_metrics.py eval/results/<new-run>
Questions are development questions authored for this run, not held-out data.
"""

from __future__ import annotations

import argparse
import ast
import hashlib
import json
import os
import platform
import statistics
import subprocess
import sys
import time
from collections import Counter
from importlib.metadata import version
from pathlib import Path

from whisperer import repo
from whisperer.contracts import (
    AnalyzeChangesRequest,
    AskRequest,
    BuildSnapshotRequest,
    RegisterRepoRequest,
    RetrievalMode,
    SearchCodeRequest,
)
from whisperer.safety import (
    SymbolDiff,
    _match_symbols,
    _symbol_fingerprint,
    diff_symbols,
    impact_paths_from,
)
from whisperer.service import (
    analyze_snapshots,
    ask_snapshot,
    index_snapshot,
    search_snapshot,
)

ROOT = Path(__file__).resolve().parents[1]
QUESTIONS = [
    (
        "How are immutable source bytes captured from a Git repository?",
        "backend/whisperer/repo/__init__.py",
        "_capture_files",
    ),
    (
        "Where does register_repo validate and register local or public repositories?",
        "backend/whisperer/repo/__init__.py",
        "register_repo",
    ),
    (
        "How does build_graph collect Python definitions and resolve their edges?",
        "backend/whisperer/graph/__init__.py",
        "build_graph",
    ),
    (
        "How are long source chunks split with overlapping line ranges?",
        "backend/whisperer/retrieval/__init__.py",
        "_split_long_chunk",
    ),
    (
        "Where is BM25 keyword retrieval implemented?",
        "backend/whisperer/retrieval/__init__.py",
        "search_fts",
    ),
    (
        "How does rrf_fuse combine keyword and vector ranks?",
        "backend/whisperer/retrieval/__init__.py",
        "rrf_fuse",
    ),
    (
        "Where are query embeddings encoded and searched in Chroma?",
        "backend/whisperer/retrieval/__init__.py",
        "search_vector",
    ),
    (
        "How does graph_expand add evidence from resolved one hop neighbors?",
        "backend/whisperer/retrieval/__init__.py",
        "graph_expand",
    ),
    (
        "How does diff_symbols classify added removed and modified functions?",
        "backend/whisperer/safety/__init__.py",
        "diff_symbols",
    ),
    (
        "Where are direct call arguments checked against a changed signature?",
        "backend/whisperer/safety/__init__.py",
        "check_s03_arg_mismatch",
    ),
    (
        "How does impact_paths_from find bounded reverse dependency paths?",
        "backend/whisperer/safety/__init__.py",
        "impact_paths_from",
    ),
    (
        "Where is explicit source sharing opt in enforced before generating an answer?",
        "backend/whisperer/qa/__init__.py",
        "ask",
    ),
]


def git(path, *args):
    return subprocess.run(
        [
            "git",
            "-c",
            "user.name=Metrics Fixture",
            "-c",
            "user.email=metrics@example.test",
            *args,
        ],
        cwd=path,
        check=True,
        capture_output=True,
        timeout=60,
    ).stdout.decode("utf-8")


def save(path, obj):
    path.write_text(json.dumps(obj, indent=2, default=str) + "\n", encoding="utf-8")


def jsonl(path, rows):
    path.write_text(
        "".join(json.dumps(row, default=str) + "\n" for row in rows), encoding="utf-8"
    )


def timed(fn):
    start = time.perf_counter()
    result = fn()
    return result, time.perf_counter() - start


def stats(samples):
    ordered = sorted(samples)
    return {
        "samples": len(samples),
        "median_ms": statistics.median(samples) * 1000,
        "p95_ms": ordered[max(0, __import__("math").ceil(0.95 * len(ordered)) - 1)]
        * 1000,
    }


def optimized_diff(old_nodes, new_nodes):
    """Isolated candidate: replace repeated scans by two lookup dictionaries."""
    matches = _match_symbols(old_nodes, new_nodes)
    old_by_id = {node.symbol_id: node for node in old_nodes}
    new_by_id = {node.symbol_id: node for node in new_nodes}
    matched_old, matched_new = set(matches), set(matches.values())
    added = [node for node in new_nodes if node.symbol_id not in matched_new]
    removed = [node for node in old_nodes if node.symbol_id not in matched_old]
    unchanged, modified = [], []
    for old_id, new_id in matches.items():
        old, new = old_by_id[old_id], new_by_id[new_id]
        if _symbol_fingerprint(old) == _symbol_fingerprint(new):
            unchanged.append(old)
        else:
            modified.append((old, new))
    return SymbolDiff(added, removed, modified, unchanged)


def safety_benchmark(work, out):
    target = work / "fixture"
    target.mkdir()
    original = {
        "lib.py": "def compute(x):\n    return x * 2\n",
        "consumer.py": "from lib import compute\n\ndef run():\n    return compute(3)\n",
        "pipeline.py": "from consumer import run\n\ndef pipeline():\n    return run()\n",
        "legacy.py": "def old():\n    return 1\n\ndef render():\n    return old()\n",
        "settings.py": "def flag():\n    return True\n",
        "config.py": "from settings import flag\n\ndef enabled():\n    return flag()\n",
    }
    for path, source in original.items():
        (target / path).write_text(source, encoding="utf-8")
    git(target, "init", "-q")
    git(target, "add", ".")
    git(target, "commit", "-qm", "Controlled metrics baseline")
    registered = repo.register_repo(RegisterRepoRequest(source=str(target)))

    def capture(mode):
        return index_snapshot(
            BuildSnapshotRequest(
                repo_id=registered.repo_id, mode=mode, build_vectors=False
            )
        )

    base = capture("base")
    two = "def compute(x, y):\n    return x + y\n"
    caller = original["consumer.py"]
    # Ground truth is frozen before execution; unsupported defects remain in overall recall.
    cases = [
        (
            "removed_local",
            {"legacy.py": "def render():\n    return old()\n"},
            [("S01", "legacy.py")],
            "supported",
        ),
        (
            "broken_import",
            {"settings.py": "# removed\n"},
            [("S01", "config.py"), ("S02", "config.py")],
            "supported",
        ),
        ("missing_argument", {"lib.py": two}, [("S03", "consumer.py")], "supported"),
        (
            "extra_argument",
            {"lib.py": "def compute():\n    return 1\n"},
            [("S03", "consumer.py")],
            "supported",
        ),
        (
            "wrong_keyword",
            {
                "lib.py": "def compute(value):\n    return value\n",
                "consumer.py": caller.replace("compute(3)", "compute(x=3)"),
            },
            [("S03", "consumer.py")],
            "supported",
        ),
        (
            "duplicate_binding",
            {
                "lib.py": two,
                "consumer.py": caller.replace("compute(3)", "compute(3, x=2)"),
            },
            [("S03", "consumer.py")],
            "supported",
        ),
        (
            "two_missing_arguments",
            {"lib.py": "def compute(x, y, z):\n    return x+y+z\n"},
            [("S03", "consumer.py")],
            "supported",
        ),
        (
            "missing_keyword_only",
            {"lib.py": "def compute(x, *, y):\n    return x+y\n"},
            [("S03", "consumer.py")],
            "unsupported",
        ),
        ("unchanged", {}, [], "supported"),
        (
            "fixed_caller",
            {
                "lib.py": two,
                "consumer.py": caller.replace("compute(3)", "compute(3, 2)"),
            },
            [],
            "supported",
        ),
        (
            "default_argument",
            {"lib.py": two.replace("x, y", "x, y=2")},
            [],
            "supported",
        ),
        ("line_shift", {"lib.py": "\n\n" + original["lib.py"]}, [], "supported"),
        (
            "body_only",
            {"lib.py": original["lib.py"].replace("x * 2", "x * 3")},
            [],
            "supported",
        ),
        (
            "annotation_only",
            {"lib.py": "def compute(x: int) -> int:\n    return x * 2\n"},
            [],
            "supported",
        ),
        (
            "added_function",
            {"lib.py": original["lib.py"] + "\ndef extra():\n    return 9\n"},
            [],
            "supported",
        ),
        (
            "remove_callee_and_caller",
            {"legacy.py": "# both removed\n"},
            [],
            "supported",
        ),
        (
            "fixed_import",
            {
                "settings.py": "# removed\n",
                "config.py": "def enabled():\n    return True\n",
            },
            [],
            "supported",
        ),
        (
            "optional_keyword",
            {"lib.py": "def compute(x, *, y=2):\n    return x+y\n"},
            [],
            "unsupported",
        ),
        (
            "unpacked_args",
            {
                "lib.py": two,
                "consumer.py": caller.replace("compute(3)", "compute(*(3,))"),
            },
            [("S03", "consumer.py")],
            "unsupported",
        ),
        (
            "dynamic_call",
            {
                "lib.py": two,
                "consumer.py": "import lib\n\ndef run():\n    return getattr(lib, 'compute')(3)\n",
            },
            [("S03", "consumer.py")],
            "unsupported",
        ),
    ]
    save(out / "safety-labels.json", cases)
    rows, old_new_pairs = [], []
    for name, edits, expected, scope in cases:
        for path, source in original.items():
            (target / path).write_text(edits.get(path, source), encoding="utf-8")
        current, index_seconds = timed(lambda: capture("worktree"))
        report, seconds = timed(
            lambda current=current: analyze_snapshots(
                AnalyzeChangesRequest(
                    repo_id=registered.repo_id,
                    base_snapshot_id=base.snapshot.snapshot_id,
                    current_snapshot_id=current.snapshot.snapshot_id,
                )
            )
        )
        predicted = [
            (f.rule_id, f.current_evidence[0]["path"])
            for f in report.findings
            if f.classification == "confirmed"
        ]
        wanted, actual = Counter(expected), Counter(predicted)
        tp = sum((wanted & actual).values())
        rows.append(
            {
                "case": name,
                "scope": scope,
                "expected": expected,
                "predicted": predicted,
                "tp": tp,
                "fp": sum((actual - wanted).values()),
                "fn": sum((wanted - actual).values()),
                "review_seconds": seconds,
                "index_seconds": index_seconds,
                "report": report.model_dump(mode="json"),
            }
        )
        old_new_pairs.append((base.nodes, current.nodes))
    jsonl(out / "safety.jsonl", rows)
    # Independently labelled static reverse dependencies; includes import-owner modules.
    expected_impact = {"consumer", "consumer.run", "pipeline", "pipeline.pipeline"}
    symbol = next(n for n in base.nodes if n.qualified_name == "lib.compute")
    paths, truncated = impact_paths_from(base.graph(), symbol, 3, 200)
    predicted_impact = {p["reachable_symbol"] for p in paths}
    save(
        out / "impact.json",
        {
            "expected": sorted(expected_impact),
            "predicted": sorted(predicted_impact),
            "paths": paths,
            "truncated": truncated,
        },
    )
    supported = [r for r in rows if r["scope"] == "supported"]
    tp, fp, fn = (sum(r[key] for r in rows) for key in ("tp", "fp", "fn"))
    stp, sfp, sfn = (sum(r[key] for r in supported) for key in ("tp", "fp", "fn"))
    positives = [r for r in rows if r["expected"]]
    negatives = [r for r in rows if not r["expected"]]
    return {
        "cases": len(rows),
        "supported_cases": len(supported),
        "unsupported_cases": len(rows) - len(supported),
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "precision": tp / (tp + fp) if tp + fp else None,
        "recall": tp / (tp + fn) if tp + fn else None,
        "supported_accuracy": {
            "tp": stp,
            "fp": sfp,
            "fn": sfn,
            "precision": stp / (stp + sfp),
            "recall": stp / (stp + sfn),
        },
        "unsafe_edits": len(positives),
        "unsafe_edits_detected": sum(bool(r["predicted"]) for r in positives),
        "unsafe_edit_detection_recall": sum(bool(r["predicted"]) for r in positives)
        / len(positives),
        "false_positive_rate": sum(bool(r["fp"]) for r in negatives) / len(negatives),
        "negative_cases": len(negatives),
        "review_latency": stats([r["review_seconds"] for r in rows]),
        "index_plus_review_latency": stats(
            [r["index_seconds"] + r["review_seconds"] for r in rows]
        ),
        "impact": {
            "tp": len(expected_impact & predicted_impact),
            "fp": len(predicted_impact - expected_impact),
            "fn": len(expected_impact - predicted_impact),
            "precision": len(expected_impact & predicted_impact) / len(predicted_impact)
            if predicted_impact
            else 0,
            "recall": len(expected_impact & predicted_impact) / len(expected_impact),
        },
    }, old_new_pairs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=False)
    work = ROOT / ".whisperer" / out.name
    work.mkdir(parents=True, exist_ok=False)
    repo.MANAGED_ROOT = work / "storage"
    sha = git(ROOT, "rev-parse", "HEAD").strip()
    save(
        out / "manifest.json",
        {
            "commit": sha,
            "python": sys.version,
            "platform": platform.platform(),
            "processor": platform.processor(),
            "logical_cpus": os.cpu_count(),
            "source": str(ROOT),
            "external_generation": False,
            "embedding_model": "BAAI/bge-small-en-v1.5",
            "benchmark_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
            "versions": {
                name: version(name)
                for name in (
                    "pydantic",
                    "networkx",
                    "chromadb",
                    "sentence-transformers",
                    "torch",
                )
            },
        },
    )
    registered = repo.register_repo(RegisterRepoRequest(source=str(ROOT)))
    print("Indexing CodeOpt committed Python/Markdown (vectors enabled)", flush=True)
    snapshot, index_seconds = timed(
        lambda: index_snapshot(
            BuildSnapshotRequest(
                repo_id=registered.repo_id,
                mode="base",
                base_sha=sha,
                build_vectors=True,
            )
        )
    )
    save(
        out / "snapshot-summary.json",
        {
            "snapshot_id": snapshot.snapshot.snapshot_id,
            "manifest_hash": snapshot.snapshot.manifest_hash,
            "vector_ready": snapshot.vector_ready,
            "vector_diagnostic": snapshot.vector_diagnostic,
            "diagnostics": snapshot.snapshot.diagnostics,
        },
    )
    by_path = {entry.relative_path: entry for entry in snapshot.manifest}
    labels = []
    for i, (question, path, symbol) in enumerate(QUESTIONS, 1):
        tree = ast.parse(
            Path(by_path[path].immutable_location).read_text(encoding="utf-8")
        )
        node = next(
            n
            for n in ast.walk(tree)
            if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))
            and n.name == symbol
        )
        labels.append(
            {
                "id": i,
                "question": question,
                "path": path,
                "line": node.lineno,
                "symbol": symbol,
            }
        )
    save(out / "questions.json", labels)
    chunks = {c.chunk_id: c for c in snapshot.chunks}
    retrieval_rows, retrieval_metrics = [], {}
    for mode in RetrievalMode:
        if mode != RetrievalMode.KEYWORD and not snapshot.vector_ready:
            retrieval_metrics[mode.value] = {"unavailable": snapshot.vector_diagnostic}
            continue
        print(f"Retrieval {mode.value}", flush=True)
        durations, ranks, valid, total = [], [], 0, 0
        for case in labels:
            response, seconds = timed(
                lambda case=case, mode=mode: search_snapshot(
                    SearchCodeRequest(
                        snapshot_id=snapshot.snapshot.snapshot_id,
                        query=case["question"],
                        mode=mode,
                        k=5,
                    )
                )
            )
            entries = [chunks[key] for key in response.chunk_ids]
            rank = next(
                (
                    i
                    for i, c in enumerate(entries, 1)
                    if c.path == case["path"]
                    and c.start_line <= case["line"] <= c.end_line
                ),
                None,
            )
            ranks.append(rank)
            durations.append(seconds)
            for c in entries:
                lines = (
                    Path(by_path[c.path].immutable_location)
                    .read_bytes()
                    .decode("utf-8")
                    .splitlines(keepends=True)
                )
                total += 1
                valid += (
                    1 <= c.start_line <= c.end_line <= len(lines)
                    and "".join(lines[c.start_line - 1 : c.end_line]) == c.text
                )
            retrieval_rows.append(
                {
                    **case,
                    "mode": mode.value,
                    "first_relevant_rank": rank,
                    "elapsed_seconds": seconds,
                    "results": [
                        c.model_dump(mode="json", exclude={"text"}) for c in entries
                    ],
                    "provenance": response.provenance,
                }
            )
        # Extra repeats measure warm service calls independently of the first sweep.
        warm = []
        for _ in range(2):
            for case in labels:
                _, seconds = timed(
                    lambda case=case, mode=mode: search_snapshot(
                        SearchCodeRequest(
                            snapshot_id=snapshot.snapshot.snapshot_id,
                            query=case["question"],
                            mode=mode,
                            k=5,
                        )
                    )
                )
                warm.append(seconds)
        retrieval_metrics[mode.value] = {
            "questions": len(labels),
            "hits": sum(r is not None for r in ranks),
            "recall_at_5": sum(r is not None for r in ranks) / len(ranks),
            "mrr_at_5": sum(1 / r for r in ranks if r) / len(ranks),
            "first_sweep_latency": stats(durations),
            "warm_latency": stats(warm),
            "valid_source_spans": valid,
            "source_spans": total,
        }
    jsonl(out / "retrieval.jsonl", retrieval_rows)
    print("Running 20 controlled changes", flush=True)
    safety, pairs = safety_benchmark(work, out)
    print("Checking isolated symbol diff optimisation", flush=True)
    nodes = snapshot.nodes
    # Equivalence includes the actual project, all change cases, and add/remove/modify.
    changed = nodes[1:] + [
        nodes[0].model_copy(
            update={"symbol_id": "sym_" + "f" * 16, "qualified_name": "benchmark.added"}
        )
    ]
    changed[0] = changed[0].model_copy(update={"fingerprint": "benchmark.changed"})
    pairs += [(nodes, nodes), (nodes, changed), ([], nodes), (nodes, [])]
    equivalent = all(diff_symbols(a, b) == optimized_diff(a, b) for a, b in pairs)
    before, after = [], []
    for _ in range(9):
        _, t = timed(lambda: diff_symbols(nodes, nodes))
        before.append(t)
        _, t = timed(lambda: optimized_diff(nodes, nodes))
        after.append(t)
    qa_response, qa_seconds = timed(
        lambda: ask_snapshot(
            AskRequest(
                snapshot_id=snapshot.snapshot.snapshot_id,
                question=labels[0]["question"],
                mode="keyword",
                allow_external=False,
            )
        )
    )
    tracked = git(ROOT, "ls-tree", "-r", "--name-only", sha).splitlines()
    loc = Counter()
    for entry in snapshot.manifest:
        loc[entry.kind] += len(
            Path(entry.immutable_location).read_bytes().decode("utf-8").splitlines()
        )
    metrics = {
        "index": {
            "tracked_repo_files": len(tracked),
            "captured_files": len(snapshot.manifest),
            "files_by_kind": dict(Counter(e.kind for e in snapshot.manifest)),
            "physical_lines_by_kind": dict(loc),
            "nodes": len(nodes),
            "edges": len(snapshot.edges),
            "edges_by_resolution": dict(
                Counter(e.resolution.value for e in snapshot.edges)
            ),
            "chunks": len(snapshot.chunks),
            "seconds": index_seconds,
            "vector_ready": snapshot.vector_ready,
            "diagnostics": snapshot.snapshot.diagnostics,
        },
        "retrieval": retrieval_metrics,
        "safety": safety,
        "optimisation": {
            "function": "whisperer.safety.diff_symbols",
            "production_modified": False,
            "equivalence_cases": len(pairs),
            "equivalent": equivalent,
            "nodes": len(nodes),
            "before": stats(before),
            "after": stats(after),
            "speedup": statistics.median(before) / statistics.median(after),
            "complexity_before": "O(n^2)",
            "complexity_after": "O(n) expected; O(n) extra memory",
        },
        "generation": {
            "external_enabled": False,
            "status": qa_response.result.status.value,
            "offline_ask_seconds": qa_seconds,
            "fresh_answer_citation_accuracy": None,
        },
        "limitations": [
            "12 authored development questions; not held-out or a large-repository benchmark.",
            "Recall@5 is question hit rate: at least one returned chunk contains the labelled definition line.",
            "20 controlled changes, not production-history bugs; four cases are outside supported syntax. Unsupported defects count as misses in overall recall.",
            "Source-span round-trip validity is separate from answer semantic correctness.",
            "No external model called. Optimisation is an isolated manually authored candidate, not an agent suggestion or deployed change.",
            "Index time includes cold local model startup and any first model download; not environment dependency installation.",
        ],
    }
    save(out / "metrics.json", metrics)
    print(json.dumps(metrics, indent=2), flush=True)


if __name__ == "__main__":
    main()
