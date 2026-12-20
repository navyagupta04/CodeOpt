export const modes = ["keyword", "vector", "hybrid", "graph"] as const;
export type Mode = (typeof modes)[number];
export const modeLabel = (mode: Mode) => mode[0].toUpperCase() + mode.slice(1);

export interface Repository {
  repo_id: string; source_kind: "local" | "github"; canonical_path_or_url: string;
  default_ref: string; available: boolean; created_at: string;
}
export interface Snapshot {
  snapshot_id: string; repo_id: string; base_sha: string; mode: "base" | "worktree";
  status: "ready" | "building" | "failed"; created_at: string; files: number; nodes: number;
  edges: number; chunks: number; retrieval_ready: boolean; diagnostics: string[];
  retrieval_diagnostic?: string | null;
  ref?: string | null; label?: string;
}
export interface ReportSummary {
  report_id: string; repo_id: string; base_snapshot_id: string; current_snapshot_id: string;
  created_at: string; label?: string;
}
export interface Catalog {
  repositories: Repository[]; snapshots: Snapshot[]; reports: ReportSummary[];
  unreadable: number; root: string; python: string;
}
export interface SourceRef { path: string; start_line: number; end_line: number }
export interface Evidence extends SourceRef {
  chunk_id: string; symbol_id?: string | null; qualified_name?: string | null;
}
export interface Expansion { seed_chunk_id: string; edge_id: string; kind: string; path?: string; span?: [number, number] }
export interface DirectCall {
  edge_id: string; source_name: string | null; target_name: string | null; path: string;
  span: [number, number];
}
export interface Provenance {
  mode?: Mode; source?: string; diagnostics?: string[]; truncated?: boolean;
  expanded?: Record<string, Expansion>; exact_symbol_seeds?: string[];
  direct_calls?: DirectCall[];
  direct_calls_truncated?: boolean;
  focus_symbols?: string[];
  outgoing_calls?: DirectCall[];
  outgoing_calls_truncated?: boolean;
}
export interface SearchResult { chunk_ids: string[]; scores: number[]; provenance: Provenance }
export interface Answer {
  status: "answered" | "insufficient_evidence" | "generation_unavailable";
  answer: string | null; citations: Evidence[]; evidence: Evidence[];
  diagnostics: string[]; provenance: Provenance;
}
export interface SymbolSummary {
  symbol_id: string; qualified_name: string; kind: string; start_line: number; end_line: number;
}
export interface Finding {
  finding_id: string; rule_id: string; classification: string; severity: string;
  explanation: string; reason?: string | null;
  base_evidence: ReportRef[]; current_evidence: ReportRef[];
}
export interface ReportRef { path?: string | null; span?: [number, number] | null }
export interface ImpactPath {
  path: string[]; distance: number; evidence?: ReportRef[]; graph: string; reachable_symbol: string;
}
export interface ChangeReport extends ReportSummary {
  findings: Finding[]; changed_symbols: { qualified_name: string; change: string }[];
  impact_paths: ImpactPath[]; test_candidates: Record<string, unknown>[];
  diagnostics: string[]; coverage_unknowns: Record<string, number>; truncated: boolean;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch("/api/whisperer" + path, { ...options, cache: "no-store" });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event("whisperer:session-expired"));
    const detail = result?.message ?? result?.detail;
    throw new Error(typeof detail === "string" ? detail : Array.isArray(detail)
      ? detail.map((item) => item.msg).join(" · ") : "The Code Opt API did not return a result.");
  }
  return result as T;
}

export function post<T>(path: string, value: unknown): Promise<T> {
  return api<T>(path, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value) });
}

export async function evidence(snapshot: string, ids: string[]) {
  if (!ids.length) return [];
  return (await api<{ items: Evidence[] }>(
    "/snapshots/" + snapshot + "/evidence?ids=" + encodeURIComponent(ids.join(","))
  )).items;
}

export function repoName(repo: Pick<Repository, "canonical_path_or_url" | "repo_id">): string {
  const name = repo.canonical_path_or_url.split(/[\\/]/).filter(Boolean).at(-1) ?? "";
  return name.replace(/\.git$/, "") || repo.repo_id;
}
export function dateLabel(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })
    .format(recordDate(value));
}
export function recordDate(value: string): Date {
  return new Date(value.endsWith("Z") || /[+-]\d\d:\d\d$/.test(value) ? value : value + "Z");
}
export function spanLabel(ref: SourceRef): string {
  return ref.path + ":" + ref.start_line + (ref.end_line !== ref.start_line ? "–" + ref.end_line : "");
}
export function snapshotLabel(s: Snapshot) {
  return [s.label || (s.mode === "base" ? "Baseline" : "Worktree"), s.ref, s.base_sha.slice(0, 7)]
    .filter(Boolean).join(" · ");
}
export function reportLabel(r: ReportSummary) {
  return (r.label || "Change report") + " · " + dateLabel(r.created_at) + " · " + r.report_id.slice(-6);
}
export function downloadJson(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
