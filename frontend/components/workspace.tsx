"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Activity, BarChart3, Database, GitFork, Github, House, LogOut, Menu, MessageSquare, Plug, Settings, X } from "lucide-react";
import { api, repoName, snapshotLabel, type Catalog, type Repository, type Snapshot } from "@/lib/api";
import { Badge, CopyButton, Message, Select } from "./ui";

const links = [
  ["/", "Home", House], ["/understand", "Understand", MessageSquare],
  ["/repositories", "Repositories", Database], ["/analyse", "Analyse Changes", GitFork],
  ["/mcp", "MCP Integration", Plug], ["/evaluation", "Evaluation", BarChart3],
  ["/settings", "Settings", Settings],
] as const;

type IndexState = { status: "building" } | { status: "failed"; message: string };

interface Workspace {
  catalog: Catalog | null; error: string; reload: () => Promise<void>;
  repo: Repository | undefined; snapshot: Snapshot | undefined; snapshots: Snapshot[];
  chooseRepo: (id: string) => void; chooseSnapshot: (id: string) => void;
  indexes: Partial<Record<string, IndexState>>;
  indexingMessage: string;
  runIndexing: <T>(repoId: string, operation: () => Promise<T>) => Promise<T>;
}

const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace() { return useContext(WorkspaceContext)!; }

export function WorkspaceShell({ children, onSignOut, signingOut, authMessage }: {
  children: React.ReactNode; onSignOut: () => void; signingOut: boolean; authMessage: string;
}) {
  const route = usePathname();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [repoId, setRepoId] = useState("");
  const [snapshotId, setSnapshotId] = useState("");
  const [error, setError] = useState("");
  const [mobile, setMobile] = useState(false);
  const [indexes, setIndexes] = useState<Workspace["indexes"]>({});
  const pendingIndex = useRef<string | null>(null);
  const [activeBuild, setActiveBuild] = useState<{ busy: boolean; repo_id: string | null }>();

  const reload = useCallback(async () => {
    try {
      const state = await api<Catalog>("/workspace");
      setCatalog(state);
      setRepoId((current) => current || localStorage.getItem("whisperer.repository") || "");
      setSnapshotId((current) => current || localStorage.getItem("whisperer.snapshot") || "");
      setError("");
    } catch (error) { setError((error as Error).message); }
  }, []);
  useEffect(() => { queueMicrotask(() => { void reload(); }); }, [reload]);

  useEffect(() => {
    let stopped = false;
    let wasBusy = false;
    async function poll() {
      try {
        const status = await api<{ busy: boolean; repo_id: string | null }>("/indexing");
        if (stopped) return;
        setActiveBuild(status);
        if (wasBusy && !status.busy) void reload();
        wasBusy = status.busy;
      } catch { /* The workspace reports connection errors on load and on actions. */ }
    }
    void poll();
    const timer = window.setInterval(() => void poll(), 3000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [reload]);

  const localBuild = Object.keys(indexes).find((id) => indexes[id]?.status === "building");
  const buildingId = localBuild ?? activeBuild?.repo_id;
  const buildingRepo = catalog?.repositories.find((item) => item.repo_id === buildingId);
  const indexingMessage = localBuild || activeBuild?.busy
    ? (buildingRepo ? `${repoName(buildingRepo)} is being indexed. Wait for it to finish before starting another index.`
      : "A repository is being indexed. Wait for it to finish before starting another index.") : "";
  const visibleIndexes: Workspace["indexes"] = activeBuild?.busy && activeBuild.repo_id
    ? { ...indexes, [activeBuild.repo_id]: { status: "building" } } : indexes;

  async function runIndexing<T>(repoId: string, operation: () => Promise<T>) {
    if (pendingIndex.current || activeBuild?.busy) throw new Error(indexingMessage);
    pendingIndex.current = repoId;
    setIndexes((current) => ({ ...current, [repoId]: { status: "building" } }));
    try {
      const result = await operation();
      await reload();
      setIndexes((current) => {
        const next = { ...current };
        delete next[repoId];
        return next;
      });
      return result;
    } catch (error) {
      await reload();
      setIndexes((current) => ({ ...current, [repoId]: { status: "failed", message: (error as Error).message } }));
      throw error;
    } finally { pendingIndex.current = null; }
  }

  const repo = catalog?.repositories.find((item) => item.repo_id === repoId)
    ?? catalog?.repositories.find((item) => item.available && catalog.snapshots.some((s) => s.repo_id === item.repo_id))
    ?? catalog?.repositories.find((item) => item.available) ?? catalog?.repositories[0];
  const snapshots = catalog?.snapshots.filter((s) => s.repo_id === repo?.repo_id) ?? [];
  const snapshot = snapshots.find((s) => s.snapshot_id === snapshotId) ?? snapshots[0];
  function chooseRepo(id: string) {
    setRepoId(id); setSnapshotId("");
    localStorage.setItem("whisperer.repository", id);
    localStorage.removeItem("whisperer.snapshot");
  }
  function chooseSnapshot(id: string) {
    setSnapshotId(id); localStorage.setItem("whisperer.snapshot", id);
  }

  const activeIndex = repo && visibleIndexes[repo.repo_id];
  return <WorkspaceContext.Provider value={{ catalog, error, reload, repo, snapshot, snapshots, chooseRepo, chooseSnapshot,
    indexes: visibleIndexes, indexingMessage, runIndexing }}>
    <a className="skip-link" href="#content">Skip to content</a>
    <header className="topbar">
      <button className="button quiet icon-button menu-toggle" aria-label={mobile ? "Close navigation" : "Open navigation"}
        aria-expanded={mobile} onClick={() => setMobile(!mobile)}>{mobile ? <X size={21} /> : <Menu size={21} />}</button>
      <Link href="/" className="brand" onClick={() => setMobile(false)}><Image src="/mark.svg" width={35} height={35} alt="" priority />
        <span>Code <b>Opt</b></span></Link>
      <span className="breadcrumb">{links.find(([href]) => href === route)?.[1] ?? "Workspace"}</span>
      <div className="top-actions"><span className="local-label"><span />Local workspace</span>
        <a className="button quiet icon-button" href="https://github.com/navyagupta04/CodeOpt"
          target="_blank" rel="noreferrer" title="Code Opt on GitHub" aria-label="Code Opt on GitHub"><Github size={21} /></a>
        <button className="button secondary sign-out" type="button" disabled={signingOut} onClick={onSignOut}>
          <LogOut size={16} />{signingOut ? "Signing out…" : "Sign out"}
        </button></div>
    </header>
    <div className="workspace" data-page={route.slice(1) || "home"}>
      <aside className={"sidebar " + (mobile ? "mobile-open" : "")}>
        <p className="eyebrow nav-caption">Workspace</p>
        <nav aria-label="Workspace">{links.map(([href, label, Icon]) =>
          <Link key={href} href={href} onClick={() => setMobile(false)} aria-current={route === href ? "page" : undefined}
            className={route === href ? "active" : ""}><Icon size={19} /><span>{label}</span></Link>)}</nav>
        <div className="sidebar-context">
          <p className="eyebrow">Active context</p>
          {repo ? <><strong className="context-name"><Database size={16} />{repoName(repo)}</strong>
            {snapshot ? <><span className="truncate small" title={snapshotLabel(snapshot)}>{snapshotLabel(snapshot)}</span>
              <div className="context-snapshot"><code title={snapshot.snapshot_id}>{snapshot.snapshot_id}</code>
              <CopyButton value={snapshot.snapshot_id} label="Copy snapshot ID" compact /></div>
              <SnapshotStatus snapshot={snapshot} /></> : !activeIndex && <p className="muted small">No snapshots yet</p>}
            {activeIndex && (activeIndex.status === "building" || !snapshot) && <IndexStatus index={activeIndex} />}</>
            : <p className="muted small">{catalog ? "No repository selected" : "Waiting for backend"}</p>}
        </div>
        <div className="backend-state"><Activity size={18} /><div>
          <strong>{error ? "Backend unavailable" : catalog ? "Backend ready" : "Connecting…"}</strong>
          <span>{error ? "Check your local API" : "Local SQLite storage"}</span></div>
          {error && <button className="button quiet" onClick={() => void reload()}>Retry</button>}</div>
      </aside>
      <main id="content" className="main"><div className="page-body">
        {authMessage && <Message>{authMessage}</Message>}
        {error && <Message>{error} <button className="text-button" onClick={() => void reload()}>Retry</button></Message>}
        {children}
      </div></main>
    </div>
  </WorkspaceContext.Provider>;
}

export function IndexStatus({ index, snapshot }: { index?: IndexState; snapshot?: Snapshot }) {
  if (index?.status === "building") return <Badge tone="info">Building…</Badge>;
  if (snapshot) return <SnapshotStatus snapshot={snapshot} />;
  if (index?.status === "failed") return <Badge tone="danger">Failed</Badge>;
  return <Badge>Unindexed</Badge>;
}

export function SnapshotStatus({ snapshot }: { snapshot: Snapshot }) {
  if (snapshot.status !== "ready") return <Badge tone={snapshot.status === "failed" ? "danger" : "info"}>{snapshot.status}</Badge>;
  if (snapshot.diagnostics.length || snapshot.retrieval_diagnostic) return <Badge tone="warning">Partial index</Badge>;
  return <Badge tone="success">{snapshot.retrieval_ready ? "Indexed" : "Keyword ready"}</Badge>;
}

export function WorkspacePicker({ snapshot = true }: { snapshot?: boolean }) {
  const state = useWorkspace();
  return <div className={"picker " + (!snapshot ? "single" : "")}>
    <Select label="Repository" value={state.repo?.repo_id ?? ""} onChange={(e) => state.chooseRepo(e.target.value)}>
      {!state.catalog?.repositories.length && <option value="">No repositories</option>}
      {state.catalog?.repositories.map((repo) => <option key={repo.repo_id} value={repo.repo_id}>{repoName(repo)}</option>)}
    </Select>
    {snapshot && <Select label="Snapshot" value={state.snapshot?.snapshot_id ?? ""} onChange={(e) => state.chooseSnapshot(e.target.value)}>
      {!state.snapshots.length && <option value="">No snapshots</option>}
      {state.snapshots.map((item) => <option key={item.snapshot_id} value={item.snapshot_id}>{snapshotLabel(item)} · {item.snapshot_id.slice(-6)}</option>)}
    </Select>}
  </div>;
}
