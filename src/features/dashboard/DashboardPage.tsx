import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAppServices } from "@/app/services";
import { useAuth } from "@/app/AuthContext";
import { can } from "@/domain/auth";
import { formatDisplayDate } from "@/domain/normalize";
import { buildReportWorkbook, reportFileName } from "@/features/reports/exportReport";
import { TrackerTruncationNotice } from "@/components/TrackerTruncationNotice";

export function DashboardPage() {
  const { repository } = useAppServices();
  const { user } = useAuth();
  const findings = useQuery({ queryKey: ["findings", user?.companyId], queryFn: () => repository.listFindings() });
  const activity = useQuery({ queryKey: ["activity", user?.companyId], queryFn: () => repository.listActivity() });
  const [severity, setSeverity] = useState<"All" | "Critical" | "High" | "Medium" | "Low">("All");
  const [exportError, setExportError] = useState<string | null>(null);

  const rows = useMemo(() => findings.data?.findings ?? [], [findings.data]);
  const listMeta = findings.data;
  const open = useMemo(() => rows.filter((f) => f.Status === "Open"), [rows]);
  const filtered = severity === "All" ? open : open.filter((f) => f.Severity === severity);
  const cards = useMemo(
    () => [
      { label: "Total vulnerabilities", value: rows.length },
      { label: "Server", value: open.filter((f) => f.AssignedTeam === "Server").length },
      { label: "Endpoint", value: open.filter((f) => f.AssignedTeam === "Endpoint").length },
      { label: "Virtual Machine", value: open.filter((f) => f.AssignedTeam === "Virtual Machine").length },
    ],
    [rows, open],
  );

  const overdue = open.filter((f) => f.DueDate && Date.parse(f.DueDate) < Date.now());
  const p1 = open.filter((f) => f.Priority === "High");
  const exposure = [...open]
    .sort((a, b) => (b.AffectedAssets.split(",").length || 1) - (a.AffectedAssets.split(",").length || 1))
    .slice(0, 8);

  async function onExport() {
    setExportError(null);
    try {
      const blob = await buildReportWorkbook(rows, activity.data ?? []);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = reportFileName();
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Export failed.");
    }
  }

  if (findings.isError) {
    return (
      <div role="alert" className="rounded border border-red-300 bg-red-50 p-4">
        <h2 className="font-semibold">Data could not be loaded</h2>
        <p>{findings.error instanceof Error ? findings.error.message : "Unknown error"}</p>
        <p className="mt-2 text-sm">
          Sharing the app is not enough. You also need Edit access to the CyberGuard SharePoint site that holds
          CyberGuard_Data.xlsx.
        </p>
      </div>
    );
  }

  if (findings.isLoading) {
    return <p>Loading tracker…</p>;
  }

  if (!rows.length) {
    return (
      <div>
        <h2 className="text-2xl font-semibold">No tracked items</h2>
        <p className="mt-2">
          {can(user, "importScan")
            ? "Import a monthly scanner export to populate the tracker."
            : "No items for this company yet. Ask a company admin to import a scan."}
        </p>
        {can(user, "importScan") ? (
          <Link className="mt-4 inline-block rounded bg-teal-800 px-4 py-2 text-white" to="/import">
            Import scan
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {listMeta ? <TrackerTruncationNotice truncated={listMeta.truncated} total={listMeta.total} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold">Dashboard</h2>
        <div className="flex gap-2">
          {can(user, "importScan") ? (
            <Link className="rounded bg-teal-800 px-3 py-2 text-sm text-white" to="/import">
              Import scan
            </Link>
          ) : null}
          {can(user, "exportReport") ? (
            <button type="button" className="rounded border border-stone-400 px-3 py-2 text-sm" onClick={onExport}>
              Export report
            </button>
          ) : null}
        </div>
      </div>
      {exportError ? (
        <p role="alert" className="text-red-700">
          {exportError}
        </p>
      ) : null}

      <section aria-label="Team totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <article key={card.label} className="rounded-lg border border-stone-300 bg-white p-4 shadow-sm">
            <h3 className="text-sm text-stone-600">{card.label}</h3>
            <p className="mt-1 text-3xl font-semibold">{card.value}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <article className="rounded-lg border border-stone-300 bg-white p-4">
          <h3 className="font-semibold">Overdue and P1</h3>
          <p className="text-sm text-stone-600">
            {overdue.length} overdue · {p1.length} P1 open
          </p>
          <ul className="mt-3 space-y-2">
            {overdue.slice(0, 6).map((f) => (
              <li key={f.FindingKey}>
                <Link className="text-teal-800 underline" to={`/findings/${encodeURIComponent(f.FindingKey)}`}>
                  {f.Title}
                </Link>
                <span className="text-sm text-stone-600"> · due {formatDisplayDate(f.DueDate)}</span>
              </li>
            ))}
            {overdue.length === 0 ? <li>No overdue items.</li> : null}
          </ul>
        </article>
        <article className="rounded-lg border border-stone-300 bg-white p-4">
          <h3 className="font-semibold">Top exposure</h3>
          <ul className="mt-3 space-y-2">
            {exposure.map((f) => (
              <li key={f.FindingKey} className="flex justify-between gap-3">
                <Link className="text-teal-800 underline" to={`/findings/${encodeURIComponent(f.FindingKey)}`}>
                  {f.Title}
                </Link>
                <span className="text-sm">{f.AssignedTeam}</span>
              </li>
            ))}
          </ul>
        </article>
      </section>

      <section className="rounded-lg border border-stone-300 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">Open findings</h3>
          <label className="text-sm" htmlFor="dash-severity">
            Severity
            <select
              id="dash-severity"
              className="ml-2 rounded border border-stone-400 bg-white p-1"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as typeof severity)}
            >
              <option>All</option>
              <option>Critical</option>
              <option>High</option>
              <option>Medium</option>
              <option>Low</option>
            </select>
          </label>
        </div>
        <table className="mt-3 w-full text-left text-sm">
          <caption className="sr-only">Open findings filtered by severity</caption>
          <thead>
            <tr className="border-b border-stone-300">
              <th scope="col" className="py-2">
                Title
              </th>
              <th scope="col">Team</th>
              <th scope="col">Severity</th>
              <th scope="col">Due</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, 25).map((f) => (
              <tr key={f.FindingKey} className="border-b border-stone-200">
                <td className="py-2">
                  <Link className="text-teal-800 underline" to={`/findings/${encodeURIComponent(f.FindingKey)}`}>
                    {f.Title}
                  </Link>
                </td>
                <td>{f.AssignedTeam}</td>
                <td>{f.Severity}</td>
                <td>{formatDisplayDate(f.DueDate)}</td>
                <td>{f.Status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded-lg border border-stone-300 bg-white p-4">
        <h3 className="font-semibold">Recent activity</h3>
        <ul className="mt-3 space-y-2 text-sm">
          {(activity.data ?? []).slice(0, 8).map((a, i) => (
            <li key={`${a.Timestamp}-${i}`}>
              <span className="font-medium">{a.Action}</span> · {a.Engineer} · {a.Timestamp}
              {a.Details ? <span className="block text-stone-600">{a.Details}</span> : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
