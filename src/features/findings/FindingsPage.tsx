import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAppServices } from "@/app/services";
import { useAuth } from "@/app/AuthContext";
import { formatDisplayDate } from "@/domain/normalize";
import type { AssignedTeam, Severity, Status } from "@/domain/models";

const PAGE = 25;

export function FindingsPage() {
  const { repository } = useAppServices();
  const { user } = useAuth();
  const findings = useQuery({ queryKey: ["findings", user?.companyId], queryFn: () => repository.listFindings() });
  const [q, setQ] = useState("");
  const [team, setTeam] = useState<"All" | AssignedTeam>("All");
  const [severity, setSeverity] = useState<"All" | Severity>("All");
  const [status, setStatus] = useState<"All" | Status>("All");
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    return (findings.data ?? []).filter((f) => {
      if (team !== "All" && f.AssignedTeam !== team) return false;
      if (severity !== "All" && f.Severity !== severity) return false;
      if (status !== "All" && f.Status !== status) return false;
      if (q) {
        const hay = `${f.Title} ${f.Hostname} ${f.CVEList} ${f.Product}`.toLowerCase();
        if (!hay.includes(q.toLowerCase())) return false;
      }
      return true;
    });
  }, [findings.data, q, team, severity, status]);

  const slice = filtered.slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-semibold">Findings</h2>
      <div className="flex flex-wrap gap-3">
        <label>
          Search
          <input className="ml-2 rounded border p-1" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </label>
        <label>
          Team
          <select className="ml-2 rounded border p-1" value={team} onChange={(e) => { setTeam(e.target.value as typeof team); setPage(0); }}>
            <option>All</option>
            <option>Server</option>
            <option>Endpoint</option>
            <option>Virtual Machine</option>
            <option>Unassigned</option>
          </select>
        </label>
        <label>
          Severity
          <select className="ml-2 rounded border p-1" value={severity} onChange={(e) => { setSeverity(e.target.value as typeof severity); setPage(0); }}>
            <option>All</option>
            <option>Critical</option>
            <option>High</option>
            <option>Medium</option>
            <option>Low</option>
          </select>
        </label>
        <label>
          Status
          <select className="ml-2 rounded border p-1" value={status} onChange={(e) => { setStatus(e.target.value as typeof status); setPage(0); }}>
            <option>All</option>
            <option>Open</option>
            <option>Mitigated</option>
            <option>Allowed</option>
          </select>
        </label>
      </div>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b">
            <th className="py-2">Title</th>
            <th>Host / group</th>
            <th>Team</th>
            <th>Severity</th>
            <th>Due</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {slice.map((f) => (
            <tr key={f.FindingKey} className="border-b border-stone-200">
              <td className="py-2">
                <Link className="text-teal-800 underline" to={`/findings/${encodeURIComponent(f.FindingKey)}`}>
                  {f.Title}
                </Link>
              </td>
              <td>{f.Hostname}</td>
              <td>{f.AssignedTeam}</td>
              <td>{f.Severity}{f.ZeroDay === "Yes" ? " · zero-day" : ""}</td>
              <td>{formatDisplayDate(f.DueDate)}</td>
              <td>{f.Status}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex gap-2">
        <button type="button" disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="rounded border px-2 py-1">
          Previous
        </button>
        <span>
          Page {page + 1} of {pages}
        </span>
        <button
          type="button"
          disabled={page + 1 >= pages}
          onClick={() => setPage((p) => p + 1)}
          className="rounded border px-2 py-1"
        >
          Next
        </button>
      </div>
    </div>
  );
}
