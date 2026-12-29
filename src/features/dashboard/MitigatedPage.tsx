"use client";

import { useQuery } from "@tanstack/react-query";
import { useAppServices } from "@/app/services";
import { formatDisplayTimestamp } from "@/domain/normalize";
import { deviceCount } from "@/domain/display";
import { mitigationSlaRate, withinSla } from "@/domain/sla";

export function MitigatedPage() {
  const { repository } = useAppServices();
  const findings = useQuery({ queryKey: ["findings"], queryFn: () => repository.listFindings() });
  const rows = (findings.data ?? []).filter((row) => row.Status === "Mitigated");
  const sla = mitigationSlaRate(findings.data ?? []);

  if (findings.isError) {
    return (
      <div role="alert" className="rounded-[8px] border bg-white p-6">
        <h2 className="font-semibold">Couldn't load data from CyberGuard data</h2>
        <button type="button" className="mt-3 rounded-[8px] border px-3 py-1 hover:border-zinc-400 hover:bg-zinc-50" onClick={() => void findings.refetch()}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Mitigated vulnerabilities</h1>
      <p className="text-sm text-zinc-600">
        {sla.mitigated} mitigated · {sla.percent}% within SLA
      </p>
      <div className="overflow-x-auto rounded-[8px] border bg-white">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="p-2">Title</th>
              <th>Team</th>
              <th>Devices</th>
              <th>Mitigated by</th>
              <th>Mitigated at</th>
              <th>Within SLA</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.FindingKey} className="border-b hover:bg-zinc-50">
                <td className="p-2">{row.Title}</td>
                <td>{row.AssignedTeam}</td>
                <td>{deviceCount(row)}</td>
                <td>{row.MitigatedBy}</td>
                <td>{formatDisplayTimestamp(row.MitigatedAt)}</td>
                <td>{withinSla(row) ? "Yes" : "No"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
