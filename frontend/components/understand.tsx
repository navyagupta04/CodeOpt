"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUpRight, BookOpen, ChevronRight, ChevronsLeft, ChevronsRight, CircleUserRound,
  CodeXml, FileCode2, Files, FileText, Folder, GitBranch, GitFork, Info,
  History, Layers3, LoaderCircle, LockKeyhole, MessageSquare, Paperclip, Search, Send, ShieldCheck } from "lucide-react";
import { api, dateLabel, evidence, modeLabel, post, repoName, snapshotLabel, spanLabel,
  type Answer, type DirectCall, type Evidence, type Mode, type Provenance, type SearchResult,
  type SourceRef, type SymbolSummary } from "@/lib/api";
import { Badge, CopyButton, Empty, Message, Modes, Panel, SourcePreview } from "./ui";
import { SnapshotStatus, useWorkspace, WorkspacePicker } from "./workspace";

interface Question { text: string; mode: Mode; external: boolean }
interface QuestionHistory { snapshot: string; text: string; mode: Mode; at: string }
const historyKey = "whisperer.question-history";
interface Result {
  snapshot: string; question: Question; evidence: Evidence[]; answer?: Answer;
  provenance: Provenance; scores?: number[];
}
const suggestions = [
  [BookOpen, "Where is the application entry point?"],
  [GitFork, "Which callers depend on a key function?"],
  [CodeXml, "How does input validation work?"],
  [ShieldCheck, "Where are the error handling paths?"],
] as const;
const initial: Question = { text: "", mode: "hybrid", external: false };

function Consent({ enabled, onChange }: { enabled: boolean; onChange: (enabled: boolean) => void }) {
  return <label className="consent"><LockKeyhole size={18} /><span>
    <strong>External answers</strong><small>Send selected source to your configured model provider.</small>
  </span><input type="checkbox" role="switch" checked={enabled} onChange={(e) => onChange(e.target.checked)} /></label>;
}

function Compose({ value, onChange, submit, pending, disabled, compact }: {
  value: Question; onChange: (value: Question) => void; submit: () => void;
  pending?: boolean; disabled?: boolean; compact?: boolean;
}) {
  const action = pending ? "Searching…" : value.external ? "Ask Code Opt" : "Search repository";
  return <form className="composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
    <textarea aria-label="Repository question" placeholder="Ask a question about this repository…"
      required maxLength={1000} value={value.text} onChange={(e) => onChange({ ...value, text: e.target.value })}
      onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !pending && !disabled) {
        e.currentTarget.form?.requestSubmit();
      } }} />
    <div className="composer-footer">
      <span className="mode-note">{value.external ? <MessageSquare size={16} /> : <Search size={16} />}
        {value.external ? "Cited answer" : "Local evidence search"}</span>
      <button type="submit" className={"button primary" + (compact ? " icon-button" : "")}
        aria-label={compact ? action : undefined} title={compact ? action : undefined}
        disabled={disabled || !value.text.trim() || pending}>
        <Send size={15} />{!compact && action}</button>
    </div>
  </form>;
}

function ContextLine() {
  const { repo, snapshot, indexes } = useWorkspace();
  if (!snapshot && repo && indexes[repo.repo_id]?.status === "building") {
    return <div className="context-line"><Message tone="note">Indexing repository…</Message></div>;
  }
  if (!snapshot) return <div className="context-line"><Message tone="note"><Link href="/repositories">Choose or index a repository</Link> to search its source.</Message></div>;
  return <div className="context-line"><span><GitBranch size={16} /><b>{repoName(repo!)}</b></span>
    <SnapshotStatus snapshot={snapshot} /><span><Layers3 size={16} />{snapshotLabel(snapshot)}</span>
    <span><Files size={16} />{snapshot.files.toLocaleString()} files</span>
    <span><GitFork size={16} />{snapshot.nodes.toLocaleString()} symbols</span></div>;
}

export function Home() {
  const [question, setQuestion] = useState<Question>(initial);
  const { snapshot } = useWorkspace();
  const router = useRouter();
  return <div className="home">
    <div className="home-hero"><div className="hero-icon"><CodeXml size={33} strokeWidth={1.65} /></div>
      <h1>Code Opt</h1>
      <p>Search your code, ask questions, and inspect source evidence.</p></div>
    <div className="home-context"><WorkspacePicker /><ContextLine /></div>
    <div className="home-controls">
      <div className="retrieval-bar"><strong>Retrieval mode</strong><Modes current={question.mode}
        onChange={(mode) => setQuestion({ ...question, mode })} /></div>
      <Consent enabled={question.external} onChange={(external) => setQuestion({ ...question, external })} />
    </div>
    <Compose value={question} onChange={setQuestion} compact disabled={snapshot?.status !== "ready"}
      submit={() => { if (!snapshot || !question.text.trim()) return;
        sessionStorage.setItem("whisperer.question", JSON.stringify({ ...question, snapshot: snapshot.snapshot_id }));
        router.push("/understand");
      }} />
    <div className="suggestions"><h2>Try asking</h2><div>{suggestions.map(([Icon, questionText]) =>
      <button type="button" className="suggestion" key={questionText}
        onClick={() => setQuestion({ ...question, text: questionText })}><Icon size={19} />{questionText}</button>)}</div></div>
  </div>;
}

interface FileTree {
  folders: Map<string, FileTree>;
  files: string[];
}

function fileTree(paths: string[]): FileTree {
  const root: FileTree = { folders: new Map(), files: [] };
  for (const path of paths) {
    let node = root;
    for (const directory of path.split("/").slice(0, -1)) {
      const child = node.folders.get(directory) ?? { folders: new Map<string, FileTree>(), files: [] };
      node.folders.set(directory, child);
      node = child;
    }
    node.files.push(path);
  }
  return root;
}

function FileRows({ tree, renderFile, depth = 0 }: {
  tree: FileTree; renderFile: (path: string) => React.ReactNode; depth?: number;
}) {
  return <>
    {[...tree.folders].map(([name, child]) => <details key={name} open={depth === 0}>
      <summary><ChevronRight size={13} /><Folder size={14} /><span>{name}/</span></summary>
      <div className="tree-indent"><FileRows tree={child} renderFile={renderFile} depth={depth + 1} /></div>
    </details>)}
    {tree.files.map(renderFile)}
  </>;
}

function Explorer({ snapshot, onOpen, collapsed, onToggle }: {
  snapshot?: string; onOpen: (item: SourceRef) => void; collapsed: boolean; onToggle: () => void;
}) {
  const [fileList, setFileList] = useState<{ snapshot: string; files: string[]; error?: string }>();
  const [selected, setSelected] = useState("");
  const [find, setFind] = useState("");
  const [symbolList, setSymbolList] = useState<{ snapshot: string; path: string; symbols: SymbolSummary[]; error?: string }>();
  useEffect(() => {
    if (!snapshot) return;
    const controller = new AbortController();
    api<{ files: string[] }>("/snapshots/" + snapshot + "/explorer", { signal: controller.signal })
      .then(({ files }) => setFileList({ snapshot, files }))
      .catch((error: Error) => { if (!controller.signal.aborted) setFileList({ snapshot, files: [], error: error.message }); });
    return () => controller.abort();
  }, [snapshot]);
  useEffect(() => {
    if (!snapshot || !selected) return;
    const controller = new AbortController();
    api<{ symbols: SymbolSummary[] }>("/snapshots/" + snapshot + "/explorer?path=" + encodeURIComponent(selected), { signal: controller.signal })
      .then(({ symbols }) => setSymbolList({ snapshot, path: selected, symbols }))
      .catch((error: Error) => { if (!controller.signal.aborted) setSymbolList({ snapshot, path: selected, symbols: [], error: error.message }); });
    return () => controller.abort();
  }, [snapshot, selected]);

  const files = fileList?.snapshot === snapshot ? fileList?.files ?? [] : [];
  const filter = find.trim().toLowerCase();
  const matching = files.filter((file) => file.toLowerCase().includes(filter));
  const symbols = symbolList?.snapshot === snapshot && symbolList?.path === selected ? symbolList?.symbols ?? [] : [];
  const visibleFiles = matching.slice(0, 120);
  const renderFile = (path: string) => <button type="button" title={path} key={path}
    className={selected === path ? "active" : ""} aria-pressed={selected === path}
    onClick={() => { setSelected(path); onOpen({ path, start_line: 1, end_line: 0 }); }}>
    <FileCode2 size={14} /><span>{filter ? path : path.split("/").at(-1)}</span></button>;
  return <Panel className="explorer">
    <header className="panel-heading">
      <h2 className={collapsed ? "sr-only" : undefined}><Folder size={17} />Repository Explorer</h2>
      <button type="button" className="button secondary icon-button" aria-expanded={!collapsed}
        aria-controls="understand-files" aria-label={collapsed ? "Expand repository explorer" : "Collapse repository explorer"}
        onClick={onToggle}>{collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}</button>
    </header>
    <div className="panel-body" id="understand-files" hidden={collapsed}>
      <label className="search-input"><Search size={15} /><input placeholder="Search files…" aria-label="Find a file"
        value={find} onChange={(e) => setFind(e.target.value)} /></label>
      {fileList?.error && fileList.snapshot === snapshot && <Message>{fileList.error}</Message>}
      <div className="file-list">
        {filter ? visibleFiles.map(renderFile) : <FileRows tree={fileTree(visibleFiles)} renderFile={renderFile} />}
        {!matching.length && <span className="muted small">{!snapshot ? "Select a snapshot" :
          fileList?.snapshot !== snapshot ? "Loading files…" : "No matching files"}</span>}
      </div>
      {matching.length > 120 && <p className="muted small">120 of {matching.length} files. Narrow your search to see more.</p>}
      {selected && <div className="symbol-list"><h3>Symbols in {selected.split("/").at(-1)}</h3>
        {symbolList?.error && symbolList.path === selected && <Message>{symbolList.error}</Message>}
        {symbols.slice(0, 100).map((item) => <button key={item.symbol_id} type="button"
          onClick={() => onOpen({ ...item, path: selected })}><CodeXml size={14} />
          <span title={item.qualified_name}>{item.qualified_name.split(".").at(-1)}</span><small>{item.kind}</small></button>)}
        {!symbols.length && <p className="muted small">No symbols to show.</p>}</div>}
    </div>
  </Panel>;
}

function CallPaths({ result, pending, open, explore }: {
  result?: Result; pending: boolean;
  open: (ref: SourceRef) => void; explore: (query: string) => void;
}) {
  if (!result) return <p className="muted small">Search for a function in Graph mode to see its call paths.</p>;
  if (result.question.mode !== "graph") return <div className="stack">
    <p className="muted small">Graph mode shows who calls a function and what it calls.</p>
    <button type="button" className="button secondary small-button" disabled={pending}
      onClick={() => explore(result.question.text)}>Search in Graph mode</button>
  </div>;
  const data = result.provenance;
  if (data.source !== "graph") return <p className="muted small">Graph data was unavailable for this search. Check the snapshot index and try again.</p>;
  const inbound = data.direct_calls ?? [];
  const outbound = data.outgoing_calls ?? [];
  const focus = data.focus_symbols ?? [];
  const directIds = new Set([...inbound, ...outbound].map((edge) => edge.edge_id));
  const related = Object.values(data.expanded ?? {}).filter((edge, index, edges) =>
    !directIds.has(edge.edge_id) && edges.findIndex((item) => item.edge_id === edge.edge_id) === index);
  const renderCall = (call: DirectCall, focusName: string) => <li className="call-row" key={call.edge_id}>
    <div className="call-direction">
      {[call.source_name, call.target_name].map((name, index) => <div className="call-endpoint" key={index}>
        {index === 1 && <ArrowDown size={14} aria-label="calls" />}
        {name && name !== focusName ? <button type="button" className="text-button" disabled={pending}
          title={"Explore calls for " + name} onClick={() => explore(name)}><code>{name}</code></button>
          : <code className="call-focus-name">{name ?? "Unknown symbol"}</code>}
      </div>)}
    </div>
    <button type="button" className="text-button call-site" onClick={() => open({
      path: call.path, start_line: call.span[0], end_line: call.span[1],
    })}><FileCode2 size={13} />{call.path}:{call.span[0]}</button>
  </li>;
  return <>
    {!focus.length && <p className="muted small">{data.focus_symbols === undefined
      ? "Run the search against the updated local API to see named call paths."
      : "No function matched by name. Search for a function such as app.run to see its direct calls."}</p>}
    {!!focus.length && <p className="muted small">Arrows point from caller to callee. Select a symbol to follow its calls or a line to open the source.</p>}
    {focus.map((name) => {
      const callers = inbound.filter((call) => call.target_name === name);
      const callees = outbound.filter((call) => call.source_name === name);
      return <section key={name} className="call-focus">
        <h2><GitFork size={15} /><code>{name}</code></h2>
        <h3>Called by <small>{callers.length}</small></h3>
        {callers.length ? <ul>{callers.map((call) => renderCall(call, name))}</ul>
          : <p className="muted small">No resolved callers.</p>}
        <h3>Calls <small>{callees.length}</small></h3>
        {callees.length ? <ul>{callees.map((call) => renderCall(call, name))}</ul>
          : <p className="muted small">No resolved calls from this symbol.</p>}
      </section>;
    })}
    {(data.direct_calls_truncated || data.outgoing_calls_truncated) &&
      <p className="muted small">Some direct call sites were omitted at the display limit.</p>}
    {!!related.length && <details><summary>Other retrieved relationships ({related.length})</summary>
      <ul className="graph-expansions">{related.map(({ edge_id, kind, path, span }) => <li key={edge_id}>
        <span>{kind} </span>
        {path && span && <button type="button" className="text-button"
          onClick={() => open({ path, start_line: span[0], end_line: span[1] })}>
          {path}:{span[0]}</button>}
      </li>)}</ul>
    </details>}
  </>;
}

export function Understand() {
  const workspace = useWorkspace();
  const snapshotId = workspace.snapshot?.snapshot_id;
  const [question, setQuestion] = useState<Question>(initial);
  const [waiting, setWaiting] = useState<{ snapshot: string; text: string }>();
  const pending = !!waiting;
  const inFlight = useRef(false);
  const [history, setHistory] = useState<QuestionHistory[]>();
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const entries: unknown = JSON.parse(localStorage.getItem(historyKey) ?? "[]");
        setHistory((current) => current ?? (Array.isArray(entries) ? entries : []));
      } catch { setHistory((current) => current ?? []); }
    });
  }, []);
  useEffect(() => {
    if (history) {
      try { localStorage.setItem(historyKey, JSON.stringify(history)); }
      catch { /* History stays available for this visit. */ }
    }
  }, [history]);
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState<{ snapshot: string; message: string }>();
  const [preview, setPreview] = useState<{ snapshot?: string; ref: SourceRef }>();
  const [tab, setTab] = useState<"Evidence" | "Call path" | "Details">("Evidence");
  const [explorerCollapsed, setExplorerCollapsed] = useState(false);
  const [viewerKey, setViewerKey] = useState("");
  const sourceViewer = useRef<HTMLDialogElement>(null);

  const execute = useCallback(async (submitted: Question, snapshot: string, remember = true) => {
    if (!submitted.text.trim() || inFlight.current) return;
    inFlight.current = true;
    setWaiting({ snapshot, text: submitted.text }); setResult(undefined); setError(undefined); setPreview(undefined);
    if (remember) {
      const entry = { snapshot, text: submitted.text, mode: submitted.mode, at: new Date().toISOString() };
      setHistory((current) => [entry, ...(current ?? []).filter((item) =>
        item.snapshot !== snapshot || item.text !== submitted.text || item.mode !== submitted.mode)].slice(0, 100));
    }
    try {
      if (submitted.external) {
        const { result: answer } = await post<{ result: Answer }>("/ask", {
          snapshot_id: snapshot, question: submitted.text, mode: submitted.mode, allow_external: true,
        });
        setResult({ snapshot, question: submitted, evidence: answer.evidence, provenance: answer.provenance, answer });
      } else {
        const response = await post<SearchResult>("/search", {
          snapshot_id: snapshot, query: submitted.text, mode: submitted.mode, k: 8,
        });
        setResult({ snapshot, question: submitted, evidence: await evidence(snapshot, response.chunk_ids),
          scores: response.scores, provenance: response.provenance });
      }
      setQuestion((current) => current.text === submitted.text ? { ...current, text: "" } : current);
    } catch (error) { setError({ snapshot, message: (error as Error).message }); }
    finally { inFlight.current = false; setWaiting(undefined); }
  }, []);

  useEffect(() => {
    if (workspace.snapshot?.status !== "ready" || !snapshotId) return;
    const stored = sessionStorage.getItem("whisperer.question");
    if (!stored) return;
    const queued = JSON.parse(stored) as Question & { snapshot: string };
    if (queued.snapshot !== snapshotId) return;
    sessionStorage.removeItem("whisperer.question");
    queueMicrotask(() => { setQuestion(queued); void execute(queued, snapshotId); });
  }, [snapshotId, workspace.snapshot?.status, execute]);

  const active = result?.snapshot === snapshotId ? result : undefined;
  const selected = preview?.snapshot === snapshotId ? preview?.ref : active?.evidence[0];
  const sourceKey = selected ? snapshotId + "/" + spanLabel(selected) : "";
  const open = (ref: SourceRef) => { setPreview({ snapshot: snapshotId, ref }); setTab("Evidence"); };
  const explore = (query: string) => {
    if (!snapshotId || pending) return;
    setQuestion((current) => ({ ...current, mode: "graph" }));
    void execute({ text: query, mode: "graph", external: false }, snapshotId, false);
  };
  const related = active?.evidence.filter((item, index, items) => item.qualified_name &&
    items.findIndex((candidate) => candidate.qualified_name === item.qualified_name) === index).slice(0, 5);
  const inspectorTabs = [["Evidence", FileText], ["Call path", GitFork], ["Details", Info]] as const;
  const recentQuestions = (history ?? []).filter((item) => item.snapshot === snapshotId).slice(0, 30);
  return <div className="understand-grid" data-explorer-collapsed={explorerCollapsed}>
      <div className="explorer-column">
        <Explorer key={snapshotId} snapshot={snapshotId} onOpen={open} collapsed={explorerCollapsed}
          onToggle={() => setExplorerCollapsed(!explorerCollapsed)} />
        {!explorerCollapsed && <details className="panel question-history" open>
          <summary><History size={15} />Question history</summary>
          <div className="history-list">{recentQuestions.length ? recentQuestions.map((item) =>
            <button type="button" className="history-entry" key={item.text + item.mode} title={item.text}
              disabled={pending} onClick={() => setQuestion({ text: item.text, mode: item.mode, external: false })}>
              <span>{item.text}</span><small>{dateLabel(item.at)} · {modeLabel(item.mode)}</small>
            </button>) : <p className="muted small">No questions for this snapshot yet.</p>}</div>
        </details>}
      </div>
      <section className="question-column" aria-labelledby="understand-title">
        <header className="understand-heading">
          <MessageSquare size={24} aria-hidden="true" />
          <div><h1 id="understand-title">Understand Repository</h1>
            <p>Ask questions about your codebase and inspect the source behind each result.</p></div>
        </header>
        <div className="understand-conversation stack">
            {!active && !pending && <Empty title="Explore this snapshot">
              <p>Search for a symbol or ask how part of the repository works.</p></Empty>}
            {active && <article className="transcript">
              <div className="user-question"><CircleUserRound size={21} aria-hidden="true" />
                <span>{active.question.text}</span></div>
              <div className="response"><div className="response-title"><CodeXml size={19} /><strong>Code Opt</strong>
                <Badge>{modeLabel(active.question.mode)}</Badge></div>
                <p>{active.answer?.status === "answered" ? active.answer.answer :
                  active.answer?.status === "insufficient_evidence" ? "The retrieved source does not support an answer." :
                  active.answer?.status === "generation_unavailable" ? "Answer generation is unavailable. You can still inspect the source evidence." :
                  active.evidence.length ? "Found " + active.evidence.length + " source matches. Select one to see the captured code." :
                  "No matching source was found in this snapshot."}</p>
                {!!active.answer?.citations.length && <section className="answer-references">
                  <h2><Paperclip size={15} />Key references</h2>
                  <ul>{active.answer.citations.map((citation) => <li key={citation.chunk_id}>
                    <button type="button" className="text-button" onClick={() => open(citation)}>{spanLabel(citation)}</button>
                  </li>)}</ul>
                </section>}
                <div className="answer-footer">
                  {active.answer?.answer && <CopyButton value={active.answer.answer} label="Copy answer" compact />}
                  <button type="button" className="text-button" onClick={() => setTab("Details")}>Show retrieval details</button>
                </div>
              </div>
            </article>}
            {waiting?.snapshot === snapshotId && waiting && <article className="transcript">
              <div className="user-question"><CircleUserRound size={21} aria-hidden="true" /><span>{waiting.text}</span></div>
              <div className="response waiting-response" role="status"><LoaderCircle size={19} aria-hidden="true" />
                Searching the snapshot…</div>
            </article>}
            {error?.snapshot === snapshotId && error && <Message>{error.message}</Message>}
        </div>
      </section>
      <Panel className="understand-dock">
        <div className="dock-context">
          <WorkspacePicker />
          {workspace.snapshot ? <div className="dock-status"><SnapshotStatus snapshot={workspace.snapshot} />
            <span>{workspace.snapshot.files.toLocaleString()} files</span>
            <span>{workspace.snapshot.nodes.toLocaleString()} symbols</span></div>
            : <Link className="text-button" href="/repositories">Choose or index a repository</Link>}
        </div>
        <div className="dock-settings">
          <div className="retrieval-bar"><span>Retrieval mode</span>
            <Modes current={question.mode} onChange={(mode) => setQuestion({ ...question, mode })} /></div>
          <Consent enabled={question.external} onChange={(external) => setQuestion({ ...question, external })} />
        </div>
        <Compose value={question} onChange={setQuestion} pending={pending} compact
          disabled={workspace.snapshot?.status !== "ready"}
          submit={() => { if (snapshotId) void execute(question, snapshotId); }} />
      </Panel>
      <Panel className="inspector">
        <div className="tabs" role="group" aria-label="Result inspector">{inspectorTabs.map(([item, Icon]) =>
          <button type="button" key={item} aria-pressed={tab === item} className={tab === item ? "active" : ""}
            onClick={() => setTab(item)}><Icon size={15} aria-hidden="true" />{item}</button>)}</div>
        <div className="panel-body stack">
          {tab === "Evidence" && <>
            <h2>Retrieved Chunks {active?.evidence.length ? <small>· {active.evidence.length}</small> : null}</h2>
            {active?.evidence.length ? <div className="evidence-list">{active.evidence.map((item, index) =>
              <button type="button" className={selected && spanLabel(selected) === spanLabel(item) ? "active" : ""}
                key={item.chunk_id} onClick={() => open(item)}>
                <span className="rank">{index + 1}</span><span><strong>{item.qualified_name ?? "Source excerpt"}</strong>
                  <small>{spanLabel(item)}</small></span>
                <span className="evidence-meta"><Badge>{active.provenance.expanded?.[item.chunk_id]?.kind
                  ?? active.provenance.source ?? modeLabel(active.question.mode)}</Badge>
                  {active.scores?.[index] !== undefined && <small>score {active.scores[index].toPrecision(3)}</small>}</span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </button>)}</div> : <p className="muted small">Search a snapshot or select a file to inspect source.</p>}
            {!!related?.length && <section className="inspect-section">
              <h2><GitFork size={15} />Related Symbols</h2>
              <div className="related-symbols">{related.map((item) => <button key={item.chunk_id} type="button"
                onClick={() => open(item)}><code>{item.qualified_name}</code></button>)}</div>
            </section>}
            {snapshotId && selected && <section className="inspect-section">
              <div className="preview-heading"><h2><FileCode2 size={15} />Code Preview</h2>
                <button type="button" className="button secondary small-button"
                  onClick={() => { sourceViewer.current?.showModal(); setViewerKey(sourceKey); }}>
                  Open in viewer<ArrowUpRight size={13} /></button></div>
              <SourcePreview snapshotId={snapshotId} reference={selected} />
              <dialog className="source-viewer" aria-label="Captured source viewer" ref={sourceViewer}
                key={sourceKey} onClose={() => setViewerKey("")}>
                {viewerKey === sourceKey && <SourcePreview snapshotId={snapshotId} reference={selected}
                  onClose={() => sourceViewer.current?.close()} />}
              </dialog>
            </section>}
          </>}
          {tab === "Call path" && <CallPaths result={active} pending={pending} open={open} explore={explore} />}
          {tab === "Details" && <><h2>Search details</h2>
            {active ? <><div className="key-value"><span>Mode</span><strong>{modeLabel(active.question.mode)}</strong></div>
              <div className="key-value"><span>Snapshot</span><CopyButton value={active.snapshot} label="Copy ID" /></div>
              {active.provenance.truncated && <Badge tone="warning">Results truncated</Badge>}
              {[...new Set([...(active.answer?.diagnostics ?? []), ...(active.provenance.diagnostics ?? [])])].map((entry) =>
                <Message key={entry} tone="note">{entry}</Message>)}</> : <p className="muted small">Run a search to see its details.</p>}</>}
        </div>
      </Panel>
  </div>;
}
