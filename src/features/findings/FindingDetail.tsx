"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Download, Shield } from "lucide-react";
import { useAppServices } from "@/app/services";
import { useAuth } from "@/app/AuthContext";
import { formatDisplayDate, formatDisplayTimestamp, timestampWithOffset } from "@/domain/normalize";
import { allowRisk, flagZeroDay, mitigate, reopen, unflagZeroDay } from "@/domain/status";
import { parseRiskTypes } from "@/domain/risk";
import { extractCves } from "@/domain/normalize";
import { parseTruncatedCount } from "@/domain/cells";
import { ConflictError, type ActivityAction, type Finding, type UserIdentity } from "@/domain/models";
import { priorityLabel } from "@/domain/severity";
import { deviceCount, duePill, statusTone, priorityTone } from "@/domain/display";
import { daysOverdue } from "@/domain/sla";
import { buildFixGuidance, productContext } from "@/domain/product-catalog";
import { cveReferenceLinks } from "@/domain/trusted-links";
import { backfillFindingHistory, recordFindingHistory } from "@/integrations/api/history";
import type { TicketSupportLink } from "@/integrations/persistence/support";

type Tab = "How to fix" | "Risk" | "CVEs" | "Devices" | "Details";

function cveLinkLabel(url: string): string {
  if (url.includes("nvd.nist.gov")) return "NVD";
  if (url.includes("cve.org")) return "CVE.org";
  if (url.includes("cisa.gov")) return "CISA KEV";
  if (url.includes("msrc.microsoft.com")) return "MSRC";
  return new URL(url).hostname;
}

export function FindingDetail({
  finding,
  onClose,
  onUpdated,
}: {
  finding: Finding;
  onClose: () => void;
  onUpdated?: (finding: Finding) => void;
}) {
  const { repository, identity, api } = useAppServices();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("How to fix");
  const [reason, setReason] = useState("");
  const [typedName, setTypedName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [current, setCurrent] = useState(finding);
  const [ticketProvider, setTicketProvider] = useState("servicenow");
  const [reviewTicket, setReviewTicket] = useState(false);
  const connections = useQuery({ queryKey: ["connections"], queryFn: () => api.connections(), retry: false });
  const ticketLink = useQuery({
    queryKey: ["ticket", current.FindingKey],
    queryFn: async () => (await repository.getTicketLink(current.FindingKey)) ?? (await api.getTicket(current.FindingKey)),
  });
  useEffect(() => {
    void backfillFindingHistory(api, repository);
  }, [api, repository]);
  const openedUpdatedOn = finding.UpdatedOn;
  const guidance = useMemo(
    () =>
      buildFixGuidance({
        product: current.Product,
        title: current.Title,
        scannerSolution: current.MitigationSteps,
        cves: extractCves(current.CVEList),
        os: current.OperatingSystem,
        referenceLink: current.ReferenceLink,
      }),
    [current],
  );
  const due = duePill(current);
  const risks = parseRiskTypes(current.RiskTypes);
  const cves = extractCves(current.CVEList);
  const devices = (current.IPAddress || current.Hostname)
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith("…"));
  const hiddenDevices = parseTruncatedCount(current.IPAddress) ?? 0;
  const truncated = hiddenDevices > 0 || current.DataNote.includes("… +") || /… \+\d+ more/.test(current.IPAddress);

  const act = useMutation({
    mutationFn: async (input: {
      apply: (f: Finding, actor: UserIdentity) => Finding;
      action: ActivityAction;
      details?: string;
    }) => {
      const latest = await repository.getFinding(current.FindingKey);
      if (!latest) throw new Error("Finding was not found.");
      if (latest.UpdatedOn !== openedUpdatedOn && latest.UpdatedOn !== current.UpdatedOn) {
        setCurrent(latest);
        onUpdated?.(latest);
        throw new ConflictError(current.FindingKey);
      }
      let actor = await identity.getCurrentUser();
      if (!actor) throw new Error("Sign in required.");
      if (!actor.displayName && typedName.trim()) {
        actor = { ...actor, displayName: typedName.trim() };
      }
      const next = input.apply(latest, actor);
      const saved = await repository.updateFinding(next, latest.UpdatedOn);
      try {
        await repository.appendActivity({
          Timestamp: timestampWithOffset(),
          Engineer: actor.displayName,
          EngineerEmail: actor.email,
          Action: input.action,
          FindingKey: saved.FindingKey,
          Title: saved.Title,
          Team: saved.AssignedTeam,
          Severity: saved.Severity,
          Devices: String(deviceCount(saved)),
          Details: input.details ?? "",
        }, actor.jobTitle);
      } catch {
        setMessage("Saved, but the activity log entry could not be written.");
      }
      await recordFindingHistory(api, saved, input.action, input.details ?? "");
      return saved;
    },
    onSuccess: async (saved) => {
      setCurrent(saved);
      onUpdated?.(saved);
      setMessage((prev) => prev ?? "Saved.");
      await queryClient.invalidateQueries({ queryKey: ["findings"] });
      await queryClient.invalidateQueries({ queryKey: ["activity"] });
      await queryClient.invalidateQueries({ queryKey: ["support"] });
    },
    onError: (e) => {
      if (e instanceof ConflictError) setMessage(e.message);
      else setMessage(e instanceof Error ? e.message : "Action failed. The tracker was not updated.");
    },
  });

  const ticket = useMutation({
    mutationFn: async () => {
      const latest = await repository.getFinding(current.FindingKey);
      if (!latest) throw new Error("Finding was not found.");
      if (latest.Status !== "Open") throw new Error("Tickets can be created only for open findings.");
      if (latest.TicketNumber) throw new Error("This finding already has a ticket.");
      const created = await api.createTicket({
        provider: ticketProvider,
        findingKey: latest.FindingKey,
        title: latest.Title,
        team: latest.AssignedTeam,
        priority: latest.Priority,
        zeroDay: latest.ZeroDay === "Yes",
        dueDate: latest.DueDate,
        summary: latest.MitigationSteps || latest.Title,
      });
      const actor = await identity.getCurrentUser();
      if (!actor) throw new Error("Sign in required.");
      const link: TicketSupportLink = {
        findingKey: latest.FindingKey,
        provider: created.provider,
        remoteId: created.remoteId,
        displayNumber: created.displayNumber,
        url: created.url,
      };
      try {
        const saved = await repository.updateFinding({ ...latest, TicketNumber: created.displayNumber }, latest.UpdatedOn);
        await repository.saveTicketLink(link);
        await repository.appendActivity(
          {
            Timestamp: timestampWithOffset(),
            Engineer: actor.displayName,
            EngineerEmail: actor.email,
            Action: "Created ticket",
            FindingKey: saved.FindingKey,
            Title: saved.Title,
            Team: saved.AssignedTeam,
            Severity: saved.Severity,
            Devices: String(deviceCount(saved)),
            Details: `${created.provider} ${created.displayNumber}`,
          },
          actor.jobTitle,
        );
        return saved;
      } catch (error) {
        throw new Error(
          `Ticket ${created.displayNumber} was created, but the tracker was not updated. Retry to link the same ticket.${
            error instanceof Error ? ` ${error.message}` : ""
          }`,
        );
      }
    },
    onSuccess: async (saved) => {
      setCurrent(saved);
      onUpdated?.(saved);
      setReviewTicket(false);
      setMessage("Ticket created.");
      await queryClient.invalidateQueries({ queryKey: ["findings"] });
      await queryClient.invalidateQueries({ queryKey: ["activity"] });
      await queryClient.invalidateQueries({ queryKey: ["support"] });
      await queryClient.invalidateQueries({ queryKey: ["ticket", saved.FindingKey] });
    },
    onError: (e) => setMessage(e instanceof Error ? e.message : "The ticket was not created."),
  });

  return (
    <aside
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[672px] flex-col overflow-y-auto border-l border-zinc-200 bg-white shadow-xl"
      role="dialog"
      aria-label={current.Title}
    >
      <header className="bg-zinc-100 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-zinc-600">
              {guidance.sourceName} · {current.Product || "Product not specified"}
            </p>
            <h2 className="text-xl font-semibold">{current.Title}</h2>
            <p className="mt-1 font-mono text-xs text-zinc-600">
              {current.FindingID || current.FindingKey} · {current.AssignedTeam} ·{" "}
              {deviceCount(current) > 1 ? `${deviceCount(current)} devices` : current.Hostname}
            </p>
          </div>
          <button type="button" className="rounded-[8px] border px-2 py-1 text-sm hover:border-zinc-400 hover:bg-white" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className={`rounded-full px-2 py-0.5 ${statusTone(current.Status)}`}>{current.Status}</span>
          <span className={`rounded-full px-2 py-0.5 ${priorityTone(current.Priority)}`}>{priorityLabel(current.Priority)}</span>
          <span className="rounded-full bg-zinc-200 px-2 py-0.5">
            {current.Severity} · CVSS {current.CVSS || "n/a"}
          </span>
          {current.ZeroDay === "Yes" ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-red-800">Zero-day</span> : null}
          {due ? <span className="rounded-full bg-zinc-200 px-2 py-0.5">{due.label}</span> : null}
        </div>
        {current.Status === "Mitigated" ? (
          <div className="mt-3 rounded-[8px] bg-green-50 p-3 text-sm text-green-900">
            Mitigated · {current.MitigatedBy} · {current.MitigatedByEmail} · {formatDisplayTimestamp(current.MitigatedAt)}
          </div>
        ) : null}
        {current.Status === "Allowed" ? (
          <div className="mt-3 rounded-[8px] bg-amber-50 p-3 text-sm text-amber-950">
            Allowed · {current.AllowedBy} · {current.AllowedByEmail} · {formatDisplayTimestamp(current.AllowedAt)}
            <p className="mt-1">{current.AllowedReason}</p>
          </div>
        ) : null}
      </header>

      <section className="m-4 rounded-[8px] border border-zinc-200 p-4">
        <p className="text-sm">
          Running <strong>{current.Product || "unknown"}</strong> → Update to{" "}
          <strong className="text-green-700">{guidance.targetVersion}</strong>
        </p>
        {guidance.noPublicDownload ? (
          <p className="mt-2 text-sm">{guidance.noPublicDownload}</p>
        ) : guidance.downloadUrl ? (
          <a
            className="mt-3 inline-flex items-center gap-2 rounded-[8px] bg-[oklch(0.42_0.17_25)] px-3 py-2 text-sm text-white hover:brightness-110"
            href={guidance.downloadUrl}
            target="_blank"
            rel="noreferrer"
          >
            {guidance.downloadLabel}
            <Shield className="h-4 w-4" aria-hidden />
            {guidance.sourceName}
          </a>
        ) : null}
      </section>

      <div className="flex flex-wrap gap-2 px-4" role="tablist" aria-label="Finding details">
        {(["How to fix", "Risk", "CVEs", "Devices", "Details"] as Tab[]).map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            className={`rounded-[8px] px-3 py-1 text-sm ${tab === name ? "bg-zinc-900 text-white hover:bg-zinc-800" : "border hover:border-zinc-400 hover:bg-zinc-50"}`}
            onClick={() => setTab(name)}
          >
            {name === "CVEs" ? `CVEs (${cves.length})` : name === "Devices" ? `Devices (${deviceCount(current)})` : name}
          </button>
        ))}
      </div>

      <section className="m-4 rounded-[8px] border border-zinc-200 p-4 text-sm" role="tabpanel">
        {tab === "How to fix" ? (
          <div className="space-y-3">
            <p>{guidance.lead}</p>
            <ol className="list-decimal space-y-1 pl-5">
              {guidance.numbered.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <h3 className="font-semibold">Trusted sources</h3>
            <ul className="space-y-1">
              {guidance.sources.map((source) => (
                <li key={source.url} className="flex items-center gap-2">
                  {source.kind === "download" ? <Download className="h-4 w-4" aria-hidden /> : null}
                  {source.kind === "advisory" ? <Shield className="h-4 w-4" aria-hidden /> : null}
                  {source.kind === "guide" ? <BookOpen className="h-4 w-4" aria-hidden /> : null}
                  <a className="text-rose-800 underline hover:text-rose-950" href={source.url} target="_blank" rel="noreferrer">
                    {source.label}
                  </a>{" "}
                  · {source.source}
                </li>
              ))}
            </ul>
            <p>
              {guidance.blockedLinks} links in the scan data pointed to an unverified site and are not shown.
            </p>
          </div>
        ) : null}
        {tab === "Risk" ? (
          <div className="space-y-3">
            <div className="rounded-[8px] bg-red-50 p-3 text-red-900">
              <strong>Main risk: {risks[0]?.meta?.label ?? "Missing security update"}</strong>
              <p>{risks[0]?.meta?.meaning}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[8px] border p-2">Devices exposed: {deviceCount(current)}</div>
              <div className="rounded-[8px] border p-2">
                Severity (CVSS): {current.Severity} ({current.CVSS || "n/a"})
              </div>
              <div className="rounded-[8px] border p-2">Exploit available: {current.ExploitAvailable}</div>
              <div className="rounded-[8px] border p-2">Overdue: {daysOverdue(current) ? `${daysOverdue(current)} days` : "No"}</div>
            </div>
            <h3 className="font-semibold">What an attacker could do</h3>
            <ul className="space-y-2">
              {risks.map((risk) => (
                <li key={risk.id}>
                  <strong>{risk.meta?.label ?? risk.id}</strong>
                  {cves.length > 1 ? ` (${risk.count})` : ""}
                  <p>{risk.meta?.meaning}</p>
                </li>
              ))}
            </ul>
            <h3 className="font-semibold">Why this product matters</h3>
            <p>{productContext(current.Product, current.Title, current.OperatingSystem)}</p>
            <p>Risk types come from the scanner's vulnerability titles. Check active exploitation for each CVE in CISA KEV on the CVEs tab.</p>
          </div>
        ) : null}
        {tab === "CVEs" ? (
          <ul className="space-y-2">
            {cves.map((cve) => (
              <li key={cve}>
                {cve}{" "}
                {cveReferenceLinks([cve], current.Product).map((url) => (
                  <a key={url} className="ml-2 text-rose-800 underline hover:text-rose-950" href={url} target="_blank" rel="noreferrer">
                    {cveLinkLabel(url)}
                  </a>
                ))}
              </li>
            ))}
          </ul>
        ) : null}
        {tab === "Devices" ? (
          <div>
            <div className="grid grid-cols-2 gap-2 font-mono text-xs md:grid-cols-3">
              {devices.map((device) => (
                <div key={device}>{device}</div>
              ))}
            </div>
            {truncated ? (
              <p className="mt-2">
                {hiddenDevices || Math.max(0, deviceCount(current) - devices.length)} more devices are not listed here; the export report includes
                the full list.
              </p>
            ) : null}
          </div>
        ) : null}
        {tab === "Details" ? (
          <dl className="grid gap-2">
            <div>Operating system: {current.OperatingSystem}</div>
            <div>
              Device type · team: {current.DeviceType} · {current.AssignedTeam}
            </div>
            {deviceCount(current) === 1 ? <div>IP address: {current.IPAddress}</div> : null}
            <div>Reported: {formatDisplayDate(current.ReportedDate)}</div>
            <div>Due: {formatDisplayDate(current.DueDate)}</div>
            <div>Last seen by scanner: {formatDisplayDate(current.LastSeen)}</div>
            <div>Scan month: {current.ScanMonth}</div>
            <div>Scanner: {current.Sources}</div>
            {current.TicketNumber ? <div>Ticket: {current.TicketNumber}</div> : null}
            {ticketLink.data?.url ? (
              <div>
                {ticketLink.data.provider} ·{" "}
                <a className="text-rose-800 underline hover:text-rose-950" href={ticketLink.data.url} target="_blank" rel="noreferrer">
                  {ticketLink.data.displayNumber || current.TicketNumber}
                </a>
              </div>
            ) : null}
            {current.MitigatedBy ? (
              <div>
                Mitigated: {current.MitigatedBy} · {formatDisplayTimestamp(current.MitigatedAt)}
              </div>
            ) : null}
            {current.AllowedBy ? (
              <div>
                Allowed: {current.AllowedBy} · {formatDisplayTimestamp(current.AllowedAt)}
              </div>
            ) : null}
            {current.DataNote ? <p className="rounded-[8px] bg-amber-50 p-2">{current.DataNote}</p> : null}
          </dl>
        ) : null}
      </section>

      <section className="m-4 space-y-3 rounded-[8px] border border-zinc-200 p-4">
        {current.Status === "Open" ? (
          <>
            {user ? (
              <div className="rounded-[8px] bg-zinc-50 p-3 text-sm">
                <p className="font-medium">{user.displayName}</p>
                <p>{user.email}</p>
                {user.jobTitle ? <p className="text-xs text-zinc-500">{user.jobTitle}</p> : null}
                <p className="text-xs text-zinc-500">Recorded as engineer</p>
              </div>
            ) : (
              <label className="block text-sm">
                Engineer
                <input
                  className="mt-1 w-full rounded-[8px] border p-2"
                  placeholder="Your name"
                  value={typedName}
                  onChange={(e) => setTypedName(e.target.value)}
                  required
                />
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-[8px] bg-[oklch(0.42_0.17_25)] px-3 py-1.5 text-sm text-white hover:brightness-110"
                onClick={() => act.mutate({ apply: (row, actor) => mitigate(row, actor), action: "Marked mitigated" })}
              >
                Mark mitigated
              </button>
              <button
                type="button"
                className="rounded-[8px] border px-3 py-1.5 text-sm hover:border-zinc-400 hover:bg-zinc-50"
                onClick={() => {
                  const flagging = current.ZeroDay !== "Yes";
                  const ok = window.confirm(
                    flagging
                      ? "Priority becomes P1 · High and the due date moves to 2 days from today."
                      : "Priority and due date return to the severity-based SLA.",
                  );
                  if (!ok) return;
                  act.mutate({
                    apply: (row) => (flagging ? flagZeroDay(row) : unflagZeroDay(row)),
                    action: flagging ? "Flagged zero-day" : "Zero-day flag removed",
                  });
                }}
              >
                {current.ZeroDay === "Yes" ? "Remove zero-day flag" : "Flag as zero-day"}
              </button>
            </div>
            {current.TicketNumber || ticketLink.data ? (
              <p className="text-sm">Ticket {ticketLink.data?.displayNumber || current.TicketNumber} is already linked.</p>
            ) : (
              <div className="rounded-[8px] border p-3">
                <h3 className="font-semibold">Create ticket</h3>
                <p className="mt-1 text-sm text-zinc-600">Choose one ticketing tool. The ticket includes the remediation summary and prior actions.</p>
                <label className="mt-2 block text-sm">
                  Ticketing tool
                  <select
                    className="mt-1 w-full rounded-[8px] border p-2 hover:border-zinc-400"
                    value={ticketProvider}
                    onChange={(e) => {
                      setTicketProvider(e.target.value);
                      setReviewTicket(false);
                    }}
                  >
                    {(connections.data?.tickets ?? [
                      { id: "servicenow", label: "ServiceNow", enabled: false, reason: "Checking connections…" },
                      { id: "freshservice", label: "Freshservice", enabled: false, reason: "" },
                      { id: "serval", label: "Serval", enabled: false, reason: "" },
                    ]).map((item) => (
                      <option key={item.id} value={item.id} disabled={!item.enabled}>
                        {item.label}
                        {item.enabled ? "" : ` — ${item.reason || "unavailable"}`}
                      </option>
                    ))}
                  </select>
                </label>
                {connections.data && !connections.data.actor.engineer ? (
                  <p className="mt-2 text-sm">Only an engineer can create a ticket.</p>
                ) : null}
                {reviewTicket ? (
                  <div className="mt-2 rounded-[8px] bg-zinc-50 p-3 text-sm">
                    <p>Team: {current.AssignedTeam}</p>
                    <p>Priority: {current.Priority}{current.ZeroDay === "Yes" ? " · zero-day" : ""}</p>
                    <p>Due: {formatDisplayDate(current.DueDate)}</p>
                    <p>Summary: {current.MitigationSteps || current.Title}</p>
                    <button
                      type="button"
                      className="mt-2 rounded-[8px] bg-[oklch(0.42_0.17_25)] px-3 py-1.5 text-sm text-white hover:brightness-110"
                      onClick={() => ticket.mutate()}
                    >
                      Create ticket
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="mt-2 rounded-[8px] border px-3 py-1.5 text-sm hover:border-zinc-400 hover:bg-zinc-50 disabled:opacity-50"
                    disabled={!connections.data?.actor.engineer || !connections.data.tickets.find((item) => item.id === ticketProvider)?.enabled}
                    onClick={() => setReviewTicket(true)}
                  >
                    Review ticket
                  </button>
                )}
              </div>
            )}
            <div className="rounded-[8px] border p-3">
              <h3 className="font-semibold">Allow (accept risk)</h3>
              <textarea
                className="mt-2 w-full rounded-[8px] border p-2 text-sm hover:border-zinc-400"
                placeholder="Business reason and compensating control"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <button
                type="button"
                className="mt-2 rounded-[8px] border px-3 py-1.5 text-sm hover:border-zinc-400 hover:bg-zinc-50 disabled:opacity-50"
                disabled={!reason.trim()}
                onClick={() =>
                  act.mutate({
                    apply: (row, actor) => allowRisk(row, actor, { businessReason: reason, compensatingControl: "" }),
                    action: "Allowed",
                    details: reason,
                  })
                }
              >
                Allow this vulnerability
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            className="rounded-[8px] border px-3 py-1.5 text-sm hover:border-zinc-400 hover:bg-zinc-50"
            onClick={() => {
              if (!window.confirm("It goes back to Open and its mitigated or allowed details are cleared.")) return;
              act.mutate({ apply: (row) => reopen(row, row.LastSeen), action: "Reopened" });
            }}
          >
            Reopen
          </button>
        )}
        {act.isPending || ticket.isPending ? <p>Saving…</p> : null}
        {message ? <p role="status">{message}</p> : null}
      </section>
    </aside>
  );
}
