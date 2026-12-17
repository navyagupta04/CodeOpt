"""Audit initial labels and time two injected changes in an isolated CodeOpt clone."""
import json
import sys
import time
from collections import Counter
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "eval"))
from run_project_metrics import git, save, stats, timed  # noqa: E402
from whisperer import repo  # noqa: E402
from whisperer.contracts import AnalyzeChangesRequest, BuildSnapshotRequest, RegisterRepoRequest  # noqa: E402
from whisperer.service import analyze_snapshots, index_snapshot  # noqa: E402

out = Path(__file__).resolve().parent
metrics = json.loads((out / "metrics.json").read_text())
rows = [json.loads(line) for line in (out / "safety.jsonl").read_text().splitlines()]
audits = [
    {"case": "broken_import", "correction": "Removing the imported function leaves both an import (config.py:1, S02) and a call (config.py:4, S01) broken. Both findings are valid; original label omitted S01."},
    {"case": "missing_keyword_only", "correction": "Retain as a missed unsafe edit in overall recall. Keyword-only signatures are explicitly excluded by check_s03_arg_mismatch; exclude from supported-only accuracy."},
    {"case": "optional_keyword", "correction": "Keyword-only signatures are outside the checker scope; exclude from supported-only accuracy. This remains a safe-edit control in overall false-positive rate."},
    {"case": "unpacked_args,dynamic_call", "correction": "Both calls omit the newly required argument. Original empty labels meant expected abstention, not absence of a defect. Count both as missed S03 faults in overall recall; exclude from supported-only accuracy."},
]
save(out / "scoring-audit.json", {"original_results_preserved": True, "corrections": audits})
for row in rows:
    if row["case"] == "broken_import":
        row["expected"] = [["S01", "config.py"], ["S02", "config.py"]]
    if row["case"] in {"unpacked_args", "dynamic_call"}:
        row["expected"] = [["S03", "consumer.py"]]
    if row["case"] in {"missing_keyword_only", "optional_keyword"}:
        row["scope"] = "unsupported"
    expected, predicted = Counter(map(tuple, row["expected"])), Counter(map(tuple, row["predicted"]))
    row.update(tp=sum((expected & predicted).values()), fp=sum((predicted-expected).values()), fn=sum((expected-predicted).values()))
positive = [r for r in rows if r["expected"]]
negative = [r for r in rows if not r["expected"]]
supported = [r for r in rows if r["scope"] == "supported"]
def accuracy(selected):
    tp, fp, fn = (sum(r[k] for r in selected) for k in ("tp", "fp", "fn"))
    return {"tp": tp, "fp": fp, "fn": fn, "precision": tp/(tp+fp), "recall": tp/(tp+fn)}
metrics["safety"].update(accuracy(rows))
metrics["safety"].update({
    "supported_cases": len(supported), "unsupported_cases": len(rows)-len(supported),
    "supported_accuracy": accuracy(supported), "unsafe_edits": len(positive),
    "unsafe_edits_detected": sum(bool(r["predicted"]) for r in positive),
    "unsafe_edit_detection_recall": sum(bool(r["predicted"]) for r in positive)/len(positive),
    "safe_edits": len(negative), "safe_edits_flagged": sum(bool(r["predicted"]) for r in negative),
    "false_positive_rate": sum(bool(r["predicted"]) for r in negative)/len(negative),
    "negative_cases": len(negative),
    "scoring_note": "Reviewed labels; see scoring-audit.json. metrics.json is preserved unchanged.",
})
metrics["limitations"] = [
    text.replace("two unsupported changes excluded from supported accuracy", "four cases outside supported syntax; unsupported faults count as misses in overall recall")
    for text in metrics["limitations"]
]
save(out / "metrics-reviewed.json", metrics)

if (out / "full-review.json").is_file():
    full = json.loads((out / "full-review.json").read_text())
    metrics["full_project_review"] = {
        "baseline_structural_index_seconds": full["baseline_index_seconds"],
        "cases": [{k:v for k,v in row.items() if k != "report"} for row in full["cases"]],
    }
    metrics["limitations"] += [
        "Original scoring is preserved. See scoring-audit.json for explicit label corrections.",
        "Overall unsafe-edit recall includes the three unsupported faulty calls; supported-only accuracy excludes them.",
        "Only 1/2 full-project mutation probes was detected. Do not generalize perfect small-fixture impact to this repository.",
    ]
    save(out / "metrics-reviewed.json", metrics)
    print(json.dumps({"safety": metrics["safety"], "full_project_review": metrics["full_project_review"]}, indent=2))
    sys.exit(0)

work = ROOT / ".whisperer" / "project-20261215-full-review"
work.mkdir(exist_ok=False)
target = work / "checkout"
git(ROOT, "clone", "--local", "--no-hardlinks", str(ROOT), str(target))
repo.MANAGED_ROOT = work / "storage"
registered = repo.register_repo(RegisterRepoRequest(source=str(target)))
baseline, baseline_seconds = timed(lambda: index_snapshot(BuildSnapshotRequest(repo_id=registered.repo_id, mode="base", build_vectors=False)))
cases = [
    {"name": "cross_file_required_parameter", "path": "backend/whisperer/service.py",
     "before": "def read_source(snapshot_id: str, path: str, start: int | None, end: int | None) -> dict:",
     "after": "def read_source(snapshot_id: str, path: str, start: int | None, end: int | None, benchmark_required) -> dict:",
     "expected_rule": "S03", "expected_path": "backend/whisperer/api.py", "expected_line": 170},
    {"name": "same_file_required_parameter", "path": "backend/whisperer/safety/__init__.py",
     "before": "def diff_symbols(old_nodes: list[Node], new_nodes: list[Node]) -> SymbolDiff:",
     "after": "def diff_symbols(old_nodes: list[Node], new_nodes: list[Node], benchmark_required) -> SymbolDiff:",
     "expected_rule": "S03", "expected_path": "backend/whisperer/safety/__init__.py", "expected_line": 451},
]
save(out / "full-review-labels.json", cases)
original = {c["path"]: (target/c["path"]).read_text(encoding="utf-8") for c in cases}
reports = []
for case in cases:
    for path, source in original.items():
        (target/path).write_text(source, encoding="utf-8")
    assert original[case["path"]].count(case["before"]) == 1
    (target/case["path"]).write_text(original[case["path"]].replace(case["before"], case["after"]), encoding="utf-8")
    current, index_seconds = timed(lambda: index_snapshot(BuildSnapshotRequest(repo_id=registered.repo_id, mode="worktree", build_vectors=False)))
    request = AnalyzeChangesRequest(repo_id=registered.repo_id, base_snapshot_id=baseline.snapshot.snapshot_id, current_snapshot_id=current.snapshot.snapshot_id)
    durations = []
    for _ in range(5):
        report, seconds = timed(lambda: analyze_snapshots(request))
        durations.append(seconds)
    detected = any(f.rule_id == case["expected_rule"] and any(e["path"] == case["expected_path"] and e["span"][0] == case["expected_line"] for e in f.current_evidence) for f in report.findings)
    reports.append({**case, "detected": detected, "current_index_seconds": index_seconds,
        "review_latency": stats(durations), "report": report.model_dump(mode="json")})
save(out / "full-review.json", {"baseline_index_seconds": baseline_seconds, "nodes": len(baseline.nodes), "cases": reports})
metrics["full_project_review"] = {"baseline_structural_index_seconds": baseline_seconds,
    "cases": [{k:v for k,v in r.items() if k != "report"} for r in reports]}
metrics["limitations"] += [
    "Reviewed scoring corrections are recorded separately; original raw outputs and metrics are preserved.",
    "Four keyword-only/dynamic/unpacking cases are outside supported-only scope. The missed unsafe keyword-only change remains in overall defect recall.",
    "Overall review accuracy on the six-file controlled fixture must be distinguished from the two full-project mutation probes.",
]
save(out / "metrics-reviewed.json", metrics)
print(json.dumps({"safety": metrics["safety"], "full_project_review": metrics["full_project_review"]}, indent=2))
