"use client";

import { BookOpen, Braces, GitFork, Plug, Terminal } from "lucide-react";
import { reportLabel, snapshotLabel } from "@/lib/api";
import { CopyButton, PageHeading, Panel } from "./ui";
import { useWorkspace, WorkspacePicker } from "./workspace";

const tools = [
  ["search_code", "snapshot_id, query, mode?, k?", "Return ranked source previews, file spans, and symbol IDs."],
  ["impact_of_change", "snapshot_id, symbol_id, depth?, limit?", "Follow resolved relationships to potential dependents with source evidence."],
  ["get_change_report", "report_id", "Read a saved change report with findings, evidence, and diagnostics."],
];

export function Mcp() {
  const { catalog, repo, snapshot } = useWorkspace();
  const report = catalog?.reports.find((item) => item.repo_id === repo?.repo_id);
  const python = catalog?.python ?? "/path/to/venv/bin/python";
  const root = catalog?.root ?? "/path/to/CodeOpt";
  const toml = "[mcp_servers.whisperer]\ncommand = " + JSON.stringify(python) +
    '\nargs = ["-m", "whisperer.mcp_server"]\ncwd = ' + JSON.stringify(root);
  const quote = (value: string) => "'" + value.replaceAll("'", "''") + "'";
  const launch = root.includes("\\") ? "Set-Location " + quote(root) + "\n& " + quote(python) + " -m whisperer.mcp_server"
    : "cd " + JSON.stringify(root) + "\n" + JSON.stringify(python) + " -m whisperer.mcp_server";

  const prompts = [
    "Use search_code on snapshot " + (snapshot?.snapshot_id ?? "<snapshot-id>") + " to find a function and show its source.",
    "Use impact_of_change on snapshot " + (snapshot?.snapshot_id ?? "<snapshot-id>") + " for <symbol-id> at depth 3.",
    "Use get_change_report to read " + (report?.report_id ?? "<report-id>") + " and explain its findings.",
  ];
  return <>
    <PageHeading title="MCP integration" description="Connect a coding agent to Code Opt’s read-only search, impact, and report tools." />
    <div className="stack mcp-content">
    <div className="split">
      <Panel title="Local server" icon={<Terminal size={18} />} action={<CopyButton value={launch} label="Copy command" />}>
        <div className="panel-body stack"><p>Codex starts the stdio server from the workspace folder in the configuration below.</p>
          <pre className="code-block">{launch}</pre></div>
      </Panel>
      <Panel title="Repository context" icon={<BookOpen size={18} />}>
        <div className="panel-body stack"><WorkspacePicker />
          {snapshot && <strong>{snapshotLabel(snapshot)}</strong>}
          <div className="key-value"><span>Snapshot ID</span><span className="inline-nowrap">
            <code>{snapshot?.snapshot_id ?? "No snapshot selected"}</code><CopyButton value={snapshot?.snapshot_id ?? ""} compact label="Copy snapshot ID" /></span></div>
          {report && <strong>{reportLabel(report)}</strong>}
          <div className="key-value"><span>Latest report</span><span className="inline-nowrap">
            <code>{report?.report_id ?? "No report yet"}</code><CopyButton value={report?.report_id ?? ""} compact label="Copy report ID" /></span></div>
        </div>
      </Panel>
    </div>
    <Panel title="Codex configuration" icon={<Braces size={18} />} action={<CopyButton value={toml} label="Copy TOML" />}>
      <div className="panel-body stack"><p>Add this section to <code>config.toml</code>, then open a new local Codex chat.</p>
        <pre className="code-block">{toml}</pre></div>
    </Panel>
    <Panel title="Available tools" icon={<GitFork size={18} />}>
      <div className="table-wrap"><table><thead><tr><th>Tool</th><th>Parameters</th><th>What it returns</th></tr></thead>
        <tbody>{tools.map(([name, params, description]) =>
          <tr key={name}><td><code>{name}</code></td><td><code>{params}</code></td><td>{description}</td></tr>)}</tbody></table></div>
    </Panel>
    <div className="split">
      <Panel title="Example prompts" icon={<Plug size={18} />}><div className="panel-body stack">
        {prompts.map((prompt) => <div key={prompt} className="prompt-row"><span>{prompt}</span><CopyButton value={prompt} label="Copy prompt" compact /></div>)}
      </div></Panel>
      <Panel title="Connection checks" icon={<BookOpen size={18} />}><div className="panel-body stack">
        <p>Use <code>codex mcp list</code> to check configuration. Then ask Codex to call <code>search_code</code> with the active snapshot ID.</p>
        <p className="muted">If a snapshot cannot be found, confirm the server’s working directory is the same folder you used to index it.</p>
        <a href="https://developers.openai.com/codex/mcp" target="_blank" rel="noreferrer" className="button secondary">Read Codex MCP documentation</a>
      </div></Panel>
    </div>
    </div>
  </>;
}
