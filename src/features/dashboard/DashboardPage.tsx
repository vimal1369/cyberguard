"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { FileOutput, Import, RefreshCw, Server, Monitor, Laptop, Layers } from "lucide-react";
import { useAppServices } from "@/app/services";
import { useAuth } from "@/app/AuthContext";
import { formatDisplayTimestamp } from "@/domain/normalize";
import { buildReportWorkbook, reportFileName } from "@/features/reports/exportReport";
import { FindingDetail } from "@/features/findings/FindingDetail";
import { ImportPage } from "@/features/imports/ImportPage";
import type { AssignedTeam, Finding, Severity } from "@/domain/models";
import { PAGE_SIZE } from "@/domain/models";
import {
  deviceCount,
  deviceLabel,
  duePill,
  priorityTone,
  severityBarColor,
  severityTone,
  statusTone,
  uniqueDevices,
  versionChip,
} from "@/domain/display";
import { isOverdue, mitigationSlaRate } from "@/domain/sla";
import { priorityLabel } from "@/domain/severity";

type TeamFilter = "all" | AssignedTeam;
type StatusFilter = "Open" | "Overdue" | "Zero-day" | "Mitigated" | "Allowed" | "All";
type SeverityFilter = "All" | Severity | "Unrated";

const TEAM_CARDS: Array<{ id: TeamFilter; label: string; icon: typeof Layers }> = [
  { id: "all", label: "Total Vulnerabilities", icon: Layers },
  { id: "Server", label: "Server", icon: Server },
  { id: "Endpoint", label: "Endpoint", icon: Monitor },
  { id: "Virtual Machine", label: "Virtual Machine", icon: Laptop },
];

function matchesTeam(finding: Finding, team: TeamFilter): boolean {
  return team === "all" || finding.AssignedTeam === team;
}

function isUnrated(finding: Finding): boolean {
  return !["Critical", "High", "Medium", "Low"].includes(finding.Severity);
}

function TeamCard({
  label,
  icon: Icon,
  rows,
  active,
  onClick,
}: {
  label: string;
  icon: typeof Layers;
  rows: Finding[];
  active: boolean;
  onClick: () => void;
}) {
  const teamOpen = rows.filter((row) => row.Status === "Open");
  const teamOverdue = teamOpen.filter((row) => isOverdue(row)).length;
  const counts = {
    Critical: teamOpen.filter((row) => row.Severity === "Critical").length,
    High: teamOpen.filter((row) => row.Severity === "High").length,
    Medium: teamOpen.filter((row) => row.Severity === "Medium").length,
    Low: teamOpen.filter((row) => row.Severity === "Low").length,
    Unrated: teamOpen.filter(isUnrated).length,
  };
  const total = Math.max(1, teamOpen.length);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-[8px] border bg-white p-4 text-left transition hover:border-rose-300 ${active ? "border-rose-500 ring-2 ring-rose-200" : "border-zinc-200"}`}
    >
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-2 text-sm text-zinc-600">
          <Icon className="h-4 w-4" aria-hidden />
          {label}
        </span>
        {teamOverdue ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800">{teamOverdue} overdue</span> : null}
      </div>
      <p className="mt-2 text-3xl font-semibold">{teamOpen.length}</p>
      <p className="text-sm text-zinc-600">open · {uniqueDevices(teamOpen)} devices</p>
      <div className="mt-3 flex h-2 overflow-hidden rounded">
        {(["Critical", "High", "Medium", "Low", "Unrated"] as const).map((level) =>
          counts[level] ? (
            <span key={level} className={severityBarColor(level)} style={{ width: `${(counts[level] / total) * 100}%` }} />
          ) : null,
        )}
      </div>
      <p className="mt-2 text-xs text-zinc-600">
        {counts.Critical} critical · {counts.High} high · {counts.Medium} medium · {counts.Low} low
        {counts.Unrated ? ` · ${counts.Unrated} unrated` : ""}
      </p>
    </button>
  );
}

export function DashboardPage() {
  const { repository } = useAppServices();
  const { user } = useAuth();
  const findings = useQuery({ queryKey: ["findings"], queryFn: () => repository.listFindings() });
  const activity = useQuery({ queryKey: ["activity"], queryFn: () => repository.listActivity() });
  const support = useQuery({ queryKey: ["support"], queryFn: () => repository.listSupport() });
  const [team, setTeam] = useState<TeamFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("Open");
  const [severity, setSeverity] = useState<SeverityFilter>("All");
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(40);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Finding | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const rows = findings.data ?? [];
  const pageRows = rows.length > PAGE_SIZE ? rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) : rows;
  const scoped = pageRows.filter((row) => matchesTeam(row, team));
  const open = scoped.filter((row) => row.Status === "Open");
  const overdue = open.filter((row) => isOverdue(row));
  const zeroDays = open.filter((row) => row.ZeroDay === "Yes");
  const sla = mitigationSlaRate(rows);
  const statusScoped = useMemo(() => {
    return scoped.filter((finding) => {
      if (status === "Open" && finding.Status !== "Open") return false;
      if (status === "Overdue" && !isOverdue(finding)) return false;
      if (status === "Zero-day" && !(finding.Status === "Open" && finding.ZeroDay === "Yes")) return false;
      if (status === "Mitigated" && finding.Status !== "Mitigated") return false;
      if (status === "Allowed" && finding.Status !== "Allowed") return false;
      if (search) {
        const hay = `${finding.Title} ${finding.Product} ${finding.FindingID} ${finding.CVEList} ${finding.Hostname} ${finding.IPAddress}`.toLowerCase();
        if (!hay.includes(search.toLowerCase())) return false;
      }
      return true;
    });
  }, [scoped, status, search]);

  const filtered = useMemo(() => {
    return statusScoped.filter((finding) => {
      if (severity === "All") return true;
      if (severity === "Unrated") return isUnrated(finding);
      return finding.Severity === severity;
    });
  }, [statusScoped, severity]);

  const grouped = (["Critical", "High", "Medium", "Low", "Unrated"] as Array<Severity | "Unrated">)
    .map((level) => ({
      level,
      rows: filtered
        .filter((row) => (level === "Unrated" ? isUnrated(row) : row.Severity === level))
        .sort((a, b) => {
          const zd = Number(b.Status === "Open" && b.ZeroDay === "Yes") - Number(a.Status === "Open" && a.ZeroDay === "Yes");
          if (zd) return zd;
          const od = Number(isOverdue(b)) - Number(isOverdue(a));
          if (od) return od;
          const pr = (a.Priority === "High" ? 0 : a.Priority === "Medium" ? 1 : 2) - (b.Priority === "High" ? 0 : b.Priority === "Medium" ? 1 : 2);
          if (pr) return pr;
          return deviceCount(b) - deviceCount(a);
        }),
    }))
    .filter((group) => group.rows.length);

  const visibleKeys = new Set(
    grouped
      .flatMap((group) => group.rows)
      .slice(0, visible)
      .map((row) => row.FindingKey),
  );

  const exposure = [...open]
    .sort((a, b) => deviceCount(b) - deviceCount(a) || a.Priority.localeCompare(b.Priority))
    .slice(0, 10);
  const maxDevices = Math.max(1, ...exposure.map(deviceCount));
  const pageCount = Math.ceil(rows.length / PAGE_SIZE);
  const unratedPresent = scoped.some(isUnrated);

  async function onExport() {
    setExportError(null);
    setExporting(true);
    try {
      const blob = await buildReportWorkbook(rows, activity.data ?? [], user?.displayName ?? "", support.data ?? []);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = reportFileName();
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError("Couldn't build the report. Try again.");
    } finally {
      setExporting(false);
    }
  }

  if (findings.isError) {
    return (
      <div role="alert" className="rounded-[8px] border border-zinc-200 bg-white p-6">
        <h2 className="text-lg font-semibold">Couldn't load data from CyberGuard data</h2>
        <button
          type="button"
          className="mt-4 rounded-[8px] bg-[oklch(0.42_0.17_25)] px-3 py-2 text-white hover:brightness-110"
          onClick={() => void findings.refetch()}
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Vulnerability report</h1>
          <p className="text-sm text-zinc-600">
            {open.length} open · <span className={overdue.length ? "text-red-700" : ""}>{overdue.length} overdue</span> ·{" "}
            {uniqueDevices(open)} devices exposed ·{" "}
            <span className={zeroDays.length ? "text-red-700" : ""}>{zeroDays.length} zero-day</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="inline-flex items-center gap-2 rounded-[8px] border px-3 py-2 text-sm hover:border-zinc-400 hover:bg-zinc-50" onClick={() => setImportOpen(true)}>
            <Import className="h-4 w-4" aria-hidden />
            Import scan
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-[8px] border px-3 py-2 text-sm hover:border-zinc-400 hover:bg-zinc-50"
            onClick={() => {
              void findings.refetch();
              void activity.refetch();
              void support.refetch();
            }}
          >
            <RefreshCw className={`h-4 w-4 ${findings.isFetching ? "animate-spin" : ""}`} aria-hidden />
            Refresh
          </button>
          <button type="button" className="inline-flex items-center gap-2 rounded-[8px] border px-3 py-2 text-sm hover:border-zinc-400 hover:bg-zinc-50" onClick={() => void onExport()}>
            <FileOutput className="h-4 w-4" aria-hidden />
            {exporting ? "Preparing report…" : "Export report"}
          </button>
          {rows.length > PAGE_SIZE ? (
            <div className="flex items-center gap-2 text-sm">
              <button type="button" className="rounded-[8px] px-2 py-1 hover:bg-zinc-100 disabled:opacity-40" aria-label="Previous rows" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                ←
              </button>
              <span>
                Rows {page * PAGE_SIZE + 1}–{Math.min(rows.length, (page + 1) * PAGE_SIZE)}
              </span>
              <button type="button" className="rounded-[8px] px-2 py-1 hover:bg-zinc-100 disabled:opacity-40" aria-label="Next rows" disabled={page + 1 >= pageCount} onClick={() => setPage((p) => p + 1)}>
                →
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {exportError ? <p role="alert">{exportError}</p> : null}
      <section aria-label="Team totals" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {TEAM_CARDS.map((card) => (
          <TeamCard
            key={card.id}
            label={card.label}
            icon={card.icon}
            rows={rows.filter((row) => matchesTeam(row, card.id))}
            active={team === card.id}
            onClick={() => setTeam(team === card.id && card.id !== "all" ? "all" : card.id)}
          />
        ))}
        {rows.some((row) => row.AssignedTeam === "Unassigned") ? (
          <TeamCard
            label="Unassigned"
            icon={Layers}
            rows={rows.filter((row) => row.AssignedTeam === "Unassigned")}
            active={team === "Unassigned"}
            onClick={() => setTeam(team === "Unassigned" ? "all" : "Unassigned")}
          />
        ) : null}
      </section>

      <section className="rounded-[8px] border border-zinc-200 bg-white p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Mitigated vulnerabilities</h2>
            <p className="text-sm text-zinc-600">
              {sla.mitigated} mitigated · {sla.percent}% within SLA
            </p>
          </div>
          <Link className="rounded-[8px] px-2 py-1 text-sm text-rose-800 underline hover:bg-rose-50 hover:text-rose-950" href="/mitigated">
            View mitigated
          </Link>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section className="rounded-[8px] border border-zinc-200 bg-white p-4">
            <h2 className="font-semibold">Top exposure</h2>
            {exposure.length === 0 ? <p className="mt-2 text-sm">No open vulnerabilities</p> : null}
            <ul className="mt-3 space-y-3">
              {exposure.map((finding, index) => {
                const chip = versionChip(finding);
                return (
                  <li key={finding.FindingKey}>
                    <button type="button" className="w-full rounded-[8px] p-2 text-left hover:bg-zinc-50" onClick={() => setSelected(finding)}>
                      <div className="flex justify-between gap-2 text-sm">
                        <span>
                          {index + 1}. {finding.Title}
                        </span>
                        <span>{deviceCount(finding)}</span>
                      </div>
                      <div className="mt-1 h-2 rounded bg-zinc-100">
                        <div className="h-2 rounded bg-rose-500" style={{ width: `${(deviceCount(finding) / maxDevices) * 100}%` }} />
                      </div>
                      <div className="mt-1 flex flex-wrap gap-2 text-xs">
                        <span className={`rounded-full px-2 py-0.5 ${priorityTone(finding.Priority)}`}>{priorityLabel(finding.Priority)}</span>
                        {isOverdue(finding) ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-red-800">Overdue</span> : null}
                        {chip ? (
                          <span className="rounded bg-zinc-100 px-2 py-0.5">
                            {chip.installed} → <span className="text-green-700">{chip.target}</span>
                          </span>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
          <section className="rounded-[8px] border border-zinc-200 bg-white p-4">
            <h2 className="font-semibold">Recent activity</h2>
            {activity.isError ? <p className="mt-2 text-sm">The activity log couldn't be loaded.</p> : null}
            {!activity.isError && (activity.data ?? []).length === 0 ? <p className="mt-2 text-sm">No activity yet.</p> : null}
            <ul className="mt-3 space-y-3 text-sm">
              {(activity.data ?? []).slice(0, 12).map((entry, index) => (
                <li key={`${entry.Timestamp}-${index}`} className="flex gap-3">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-zinc-200 text-xs">
                    {entry.Engineer.slice(0, 2).toUpperCase()}
                  </span>
                  <div>
                    <p className="font-medium">{entry.Engineer}</p>
                    <p className="text-xs text-zinc-500">{entry.EngineerEmail}</p>
                    <p>
                      {entry.Action} · {entry.Title || entry.Details}
                    </p>
                    <p className="text-xs text-zinc-500">{formatDisplayTimestamp(entry.Timestamp)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section id="vulnerabilities" className="rounded-[8px] border border-zinc-200 bg-white p-4">
          <h2 className="font-semibold">Vulnerabilities</h2>
          <input
            className="mt-3 w-full rounded-[8px] border p-2 text-sm hover:border-zinc-400"
            placeholder="Product, CVE, host, IP…"
            aria-label="Product, CVE, host, IP…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisible(40);
            }}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            {(["Open", "Overdue", "Zero-day", "Mitigated", "Allowed", "All"] as StatusFilter[]).map((chip) => {
              const count =
                chip === "All"
                  ? scoped.length
                  : chip === "Overdue"
                    ? scoped.filter((row) => isOverdue(row)).length
                    : chip === "Zero-day"
                      ? scoped.filter((row) => row.Status === "Open" && row.ZeroDay === "Yes").length
                      : scoped.filter((row) => row.Status === chip).length;
              return (
                <button
                  key={chip}
                  type="button"
                  className={`rounded-full px-3 py-1 text-xs ${status === chip ? "bg-zinc-900 text-white hover:bg-zinc-800" : "bg-zinc-100 hover:bg-zinc-200"}`}
                  onClick={() => {
                    setStatus(chip);
                    setVisible(40);
                  }}
                >
                  {chip} {count}
                </button>
              );
            })}
            {team !== "all" ? (
              <button type="button" className="rounded-full bg-rose-100 px-3 py-1 text-xs hover:bg-rose-200" onClick={() => setTeam("all")}>
                {team} ×
              </button>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {(["All", "Critical", "High", "Medium", "Low"] as Array<"All" | Severity>).map((chip) => (
              <button
                key={chip}
                type="button"
                className={`rounded-full px-3 py-1 text-xs ${severity === chip ? "bg-zinc-900 text-white hover:bg-zinc-800" : "bg-zinc-100 hover:bg-zinc-200"}`}
                onClick={() => {
                  setSeverity(chip);
                  setVisible(40);
                }}
              >
                {chip} {chip === "All" ? statusScoped.length : statusScoped.filter((row) => row.Severity === chip).length}
              </button>
            ))}
            {unratedPresent ? (
              <button
                type="button"
                className={`rounded-full px-3 py-1 text-xs ${severity === "Unrated" ? "bg-zinc-900 text-white hover:bg-zinc-800" : "bg-zinc-100 hover:bg-zinc-200"}`}
                onClick={() => {
                  setSeverity("Unrated");
                  setVisible(40);
                }}
              >
                Unrated {statusScoped.filter(isUnrated).length}
              </button>
            ) : null}
          </div>
          {filtered.length === 0 ? <p className="mt-4 text-sm">No vulnerabilities match</p> : null}
          <div className="mt-4 space-y-4">
            {grouped.map((group) => {
              const shown = group.rows.filter((row) => visibleKeys.has(row.FindingKey));
              if (!shown.length) return null;
              return (
                <div key={group.level}>
                  <div className="mb-2 flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${severityTone(group.level)}`}>{group.level}</span>
                    <span className="text-sm">{group.rows.length} vulnerabilities</span>
                  </div>
                  <ul>
                    {shown.map((finding) => {
                      const chip = versionChip(finding);
                      const due = duePill(finding);
                      return (
                        <li key={finding.FindingKey}>
                          <button
                            type="button"
                            className="flex w-full gap-3 border-b border-zinc-100 py-3 text-left hover:bg-zinc-50"
                            onClick={() => setSelected(finding)}
                          >
                            <span
                              className={`w-1 rounded ${finding.Priority === "High" ? "bg-red-600" : finding.Priority === "Medium" ? "bg-amber-400" : "bg-zinc-400"}`}
                            />
                            <span className="flex-1">
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="font-medium">{finding.Title}</span>
                                {finding.ZeroDay === "Yes" ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs">Zero-day</span> : null}
                              </span>
                              <span className="mt-1 flex flex-wrap gap-2 text-xs text-zinc-600">
                                <span className={`rounded-full px-2 py-0.5 ${priorityTone(finding.Priority)}`}>{priorityLabel(finding.Priority)}</span>
                                <span className={deviceCount(finding) === 1 ? "font-mono" : ""}>{deviceLabel(finding)}</span>
                                <span>· {finding.AssignedTeam}</span>
                                {chip ? (
                                  <span>
                                    {chip.installed} → <span className="text-green-700">{chip.target}</span>
                                  </span>
                                ) : null}
                              </span>
                              {finding.Status === "Mitigated" ? (
                                <span className="mt-1 block text-xs text-green-700">
                                  Mitigated by {finding.MitigatedBy} · {formatDisplayTimestamp(finding.MitigatedAt)}
                                </span>
                              ) : null}
                              {finding.Status === "Allowed" ? (
                                <span className="mt-1 block text-xs text-amber-800">
                                  Allowed by {finding.AllowedBy} · {formatDisplayTimestamp(finding.AllowedAt)}
                                </span>
                              ) : null}
                            </span>
                            <span className="flex flex-col items-end gap-1 text-xs">
                              <span className={`rounded-full px-2 py-0.5 ${statusTone(finding.Status)}`}>{finding.Status}</span>
                              {due ? (
                                <span className={due.tone === "red" ? "text-red-700" : due.tone === "amber" ? "text-amber-700" : "text-green-700"}>
                                  {due.label}
                                </span>
                              ) : null}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
          {filtered.length > visible ? (
            <div className="mt-3 flex items-center gap-3 text-sm">
              <button type="button" className="rounded-[8px] border px-3 py-1 hover:border-zinc-400 hover:bg-zinc-50" onClick={() => setVisible((n) => n + 40)}>
                Show more
              </button>
              <span>
                {Math.min(visible, filtered.length)} of {filtered.length}
              </span>
            </div>
          ) : filtered.length ? (
            <p className="mt-3 text-sm">
              {filtered.length} of {filtered.length}
            </p>
          ) : null}
        </section>
      </div>

      {selected ? (
        <FindingDetail
          finding={selected}
          onClose={() => setSelected(null)}
          onUpdated={(next) => setSelected(next)}
        />
      ) : null}
      {importOpen ? <ImportPage onClose={() => setImportOpen(false)} /> : null}
    </div>
  );
}
