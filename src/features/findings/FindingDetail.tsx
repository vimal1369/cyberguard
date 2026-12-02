import { useCallback, useId, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppServices } from "@/app/services";
import { formatDisplayDate } from "@/domain/normalize";
import { timestampWithOffset } from "@/domain/normalize";
import { allowRisk, flagZeroDay, mitigate, reopen, unflagZeroDay } from "@/domain/status";
import { parseRiskTypes } from "@/domain/risk";
import { sanitizeReferenceUrl } from "@/domain/trusted-links";
import { cveReferenceLinks } from "@/domain/trusted-links";
import { extractCves } from "@/domain/normalize";
import { ConflictError, ValidationError, type ActivityAction, type Finding, type UserIdentity } from "@/domain/models";
import { priorityLabel } from "@/domain/severity";

type Tab = "How to fix" | "Risk" | "CVEs" | "Devices";

export function FindingDetail() {
  const { key } = useParams();
  const findingKey = key ? decodeURIComponent(key) : "";
  const { repository, identity } = useAppServices();
  const queryClient = useQueryClient();
  const finding = useQuery({
    queryKey: ["finding", findingKey],
    queryFn: () => repository.getFinding(findingKey),
    enabled: Boolean(findingKey),
  });
  const activity = useQuery({ queryKey: ["activity"], queryFn: () => repository.listActivity() });
  const [tab, setTab] = useState<Tab>("How to fix");
  const panelId = useId();
  const tabOrder: Tab[] = ["How to fix", "Risk", "CVEs", "Devices"];

  const selectTab = useCallback((name: Tab) => setTab(name), []);

  function onTabKeyDown(event: React.KeyboardEvent, name: Tab) {
    const index = tabOrder.indexOf(name);
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectTab(tabOrder[(index + 1) % tabOrder.length]!);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectTab(tabOrder[(index - 1 + tabOrder.length) % tabOrder.length]!);
    }
  }

  function tabPanelId(name: Tab): string {
    return `${panelId}-${name.replace(/\s/g, "-")}`;
  }
  const [reason, setReason] = useState("");
  const [control, setControl] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const act = useMutation({
    mutationFn: async (input: { apply: (f: Finding, actor: UserIdentity) => Finding; action: ActivityAction; details?: string }) => {
      const current = await repository.getFinding(findingKey);
      if (!current) throw new Error("Finding was not found.");
      const actor = await identity.getCurrentUser();
      if (!actor) throw new Error("Sign in required.");
      const next = input.apply(current, actor);
      const saved = await repository.updateFinding(next, current.UpdatedOn);
      await repository.appendActivity({
        Timestamp: timestampWithOffset(),
        Engineer: actor.displayName,
        EngineerEmail: actor.email,
        Action: input.action,
        FindingKey: saved.FindingKey,
        Title: saved.Title,
        Team: saved.AssignedTeam,
        Severity: saved.Severity,
        Devices: saved.AffectedAssets,
        Details: input.details ?? "",
      });
      return saved;
    },
    onSuccess: async () => {
      setMessage("Saved.");
      await queryClient.invalidateQueries({ queryKey: ["findings"] });
      await queryClient.invalidateQueries({ queryKey: ["finding", findingKey] });
      await queryClient.invalidateQueries({ queryKey: ["activity"] });
    },
    onError: (e) => {
      if (e instanceof ConflictError) setMessage(e.message);
      else if (e instanceof ValidationError) setMessage(e.message);
      else setMessage(e instanceof Error ? e.message : "Action failed. The tracker was not updated.");
    },
  });

  if (finding.isLoading) return <p>Loading item…</p>;
  const f = finding.data;
  if (!f) return <p>Item not found.</p>;

  const link = sanitizeReferenceUrl(f.ReferenceLink);
  const cves = extractCves(f.CVEList);
  const history = (activity.data ?? []).filter((a) => a.FindingKey === f.FindingKey);

  return (
    <article className="space-y-4">
      <p>
        <Link className="text-sm text-teal-800 underline" to="/findings">
          Back to findings
        </Link>
      </p>
      <header>
        <p className="text-sm text-stone-600">
          {f.AssignedTeam} · {f.Severity} · {priorityLabel(f.Priority)} · {f.Status}
          {f.ZeroDay === "Yes" ? " · zero-day" : ""}
        </p>
        <h2 className="text-2xl font-semibold">{f.Title}</h2>
        <p className="text-stone-700">{f.Product || "Product not specified"}</p>
        {f.DataNote ? <p className="mt-2 rounded bg-amber-50 p-2 text-sm">{f.DataNote}</p> : null}
      </header>
      <dl className="grid gap-2 sm:grid-cols-2 text-sm">
        <div>
          <dt className="text-stone-500">Due</dt>
          <dd>{formatDisplayDate(f.DueDate)}</dd>
        </div>
        <div>
          <dt className="text-stone-500">Last seen</dt>
          <dd>{formatDisplayDate(f.LastSeen)}</dd>
        </div>
        <div>
          <dt className="text-stone-500">Host / grouping</dt>
          <dd>{f.Hostname}</dd>
        </div>
        <div>
          <dt className="text-stone-500">Finding ID</dt>
          <dd>{f.FindingID || "—"}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Finding details">
        {tabOrder.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`tab-${tabPanelId(name)}`}
            aria-selected={tab === name}
            aria-controls={tabPanelId(name)}
            tabIndex={tab === name ? 0 : -1}
            className={`rounded px-3 py-1 text-sm ${tab === name ? "bg-teal-800 text-white" : "border"}`}
            onClick={() => selectTab(name)}
            onKeyDown={(e) => onTabKeyDown(e, name)}
          >
            {name}
          </button>
        ))}
      </div>
      <section
        id={tabPanelId(tab)}
        aria-labelledby={`tab-${tabPanelId(tab)}`}
        className="rounded border border-stone-300 bg-white p-4"
        role="tabpanel"
      >
        {tab === "How to fix" ? (
          <div className="space-y-2 whitespace-pre-wrap text-sm">
            {f.MitigationSteps}
            <p>
              Primary reference:{" "}
              {link ? (
                <a className="text-teal-800 underline" href={link} target="_blank" rel="noreferrer">
                  {link}
                </a>
              ) : (
                "none (scanner link was not on the trusted allowlist)"
              )}
            </p>
          </div>
        ) : null}
        {tab === "Risk" ? (
          <ul className="space-y-2 text-sm">
            {parseRiskTypes(f.RiskTypes).map((r) => (
              <li key={r.id}>
                <strong>{r.meta?.label ?? r.id}</strong> ({r.count})
                <p>{r.meta?.meaning}</p>
              </li>
            ))}
          </ul>
        ) : null}
        {tab === "CVEs" ? (
          <ul className="space-y-1 text-sm">
            {cves.length === 0 ? <li>No CVE identifiers on this item. None were invented.</li> : null}
            {cves.map((cve) => (
              <li key={cve}>
                {cve}{" "}
                {cveReferenceLinks([cve], f.Product).slice(0, 3).map((url) => (
                  <a key={url} className="ml-2 text-teal-800 underline" href={url} target="_blank" rel="noreferrer">
                    {new URL(url).hostname}
                  </a>
                ))}
              </li>
            ))}
          </ul>
        ) : null}
        {tab === "Devices" ? <p className="text-sm whitespace-pre-wrap">{f.AffectedAssets || f.Hostname}</p> : null}
      </section>

      <section className="rounded border border-stone-300 bg-white p-4 space-y-3">
        <h3 className="font-semibold">Engineer actions</h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded bg-teal-800 px-3 py-1.5 text-sm text-white"
            onClick={() =>
              act.mutate({ apply: (row, actor) => mitigate(row, actor), action: "Marked mitigated" })
            }
          >
            Mark mitigated
          </button>
          <button
            type="button"
            className="rounded border px-3 py-1.5 text-sm"
            onClick={() => act.mutate({ apply: (row) => reopen(row, row.LastSeen), action: "Reopened" })}
          >
            Reopen
          </button>
          <button
            type="button"
            className="rounded border px-3 py-1.5 text-sm"
            onClick={() =>
              act.mutate({
                apply: (row) => flagZeroDay(row),
                action: "Flagged zero-day",
              })
            }
          >
            Flag zero-day
          </button>
          <button
            type="button"
            className="rounded border px-3 py-1.5 text-sm"
            onClick={() => act.mutate({ apply: (row) => unflagZeroDay(row), action: "Zero-day flag removed" })}
          >
            Remove zero-day flag
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">
            Business reason (required to allow)
            <textarea className="mt-1 w-full rounded border p-2" value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <label className="text-sm">
            Compensating control (required to allow)
            <textarea className="mt-1 w-full rounded border p-2" value={control} onChange={(e) => setControl(e.target.value)} />
          </label>
        </div>
        <button
          type="button"
          className="rounded border border-amber-700 px-3 py-1.5 text-sm"
          onClick={() =>
            act.mutate({
              apply: (row, actor) =>
                allowRisk(row, actor, {
                  businessReason: reason,
                  compensatingControl: control,
                }),
              action: "Allowed",
              details: `${reason} | ${control}`,
            })
          }
        >
          Allow risk
        </button>
        <p className="text-xs text-stone-600">The signed-in name and email are written to the tracker and activity log.</p>
        {message ? <p role="status">{message}</p> : null}
      </section>

      <section>
        <h3 className="font-semibold">History</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {history.length === 0 ? <li>No item-specific activity yet.</li> : null}
          {history.map((a, i) => (
            <li key={`${a.Timestamp}-${i}`}>
              {a.Timestamp} · {a.Engineer} · {a.Action}
              {a.Details ? ` — ${a.Details}` : ""}
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
