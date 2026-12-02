import { useQuery } from "@tanstack/react-query";
import { useAppServices } from "@/app/services";
import { useAuth } from "@/app/AuthContext";

export function ActivityPage() {
  const { repository } = useAppServices();
  const { user } = useAuth();
  const activity = useQuery({ queryKey: ["activity", user?.companyId], queryFn: () => repository.listActivity() });

  return (
    <div>
      <h2 className="text-2xl font-semibold">Activity log</h2>
      <p className="mt-1 text-sm text-stone-600">Append-only. Failed writes are not shown as success.</p>
      <table className="mt-4 w-full text-left text-sm">
        <thead>
          <tr className="border-b">
            <th className="py-2">When</th>
            <th>Engineer</th>
            <th>Action</th>
            <th>Item</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {(activity.data ?? []).map((a, i) => (
            <tr key={`${a.Timestamp}-${i}`} className="border-b border-stone-200 align-top">
              <td className="py-2 whitespace-nowrap">{a.Timestamp}</td>
              <td>
                {a.Engineer}
                <div className="text-xs text-stone-500">{a.EngineerEmail}</div>
              </td>
              <td>{a.Action}</td>
              <td>{a.Title || a.FindingKey || "—"}</td>
              <td>{a.Details}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
