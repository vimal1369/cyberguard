"use client";

import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppServices } from "@/app/services";
import { assertUploadConstraints } from "@/workers/parseFile";
import { parseFileInWorker } from "@/workers/parseInWorker";
import { buildImportPreview } from "./importEngine";
import type { ImportMode, ImportPreview } from "@/domain/models";
import { DEVICE_FINDING_LIMIT } from "@/domain/models";
import { recommendedImportMode } from "@/domain/grouping";
import { importChangeCount } from "@/domain/reconciliation";
import { incompatibleExistingKeys } from "@/domain/keys";
import { recordImportHistory } from "@/integrations/api/history";

const SCANNERS = [
  { id: "tenable", label: "Tenable VM" },
  { id: "crowdstrike", label: "CrowdStrike Spotlight" },
  { id: "nessus", label: "Nessus" },
] as const;

export function ImportPage({ onClose }: { onClose: () => void }) {
  const { repository, identity, api } = useAppServices();
  const queryClient = useQueryClient();
  const existing = useQuery({ queryKey: ["findings"], queryFn: () => repository.listFindings() });
  const connections = useQuery({ queryKey: ["connections"], queryFn: () => api.connections(), retry: false });
  const [rowsRead, setRowsRead] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mode, setMode] = useState<ImportMode>("GROUPED_BY_FIX");
  const [closeMissing, setCloseMissing] = useState(false);
  const [scanMonth, setScanMonth] = useState("");
  const [tables, setTables] = useState<Awaited<ReturnType<typeof parseFileInWorker>> | null>(null);
  const [fileMeta, setFileMeta] = useState<{ name: string; size: number } | null>(null);
  const [fromApi, setFromApi] = useState(false);
  const [scanner, setScanner] = useState<(typeof SCANNERS)[number]["id"]>("tenable");
  const [nessusRun, setNessusRun] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState("");
  const stopRef = useRef(false);
  const [stopping, setStopping] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const nessusRuns = useQuery({
    queryKey: ["nessus-runs"],
    queryFn: () => api.nessusRuns(),
    enabled: scanner === "nessus" && Boolean(connections.data?.scanners.find((item) => item.id === "nessus")?.enabled),
    retry: false,
  });

  async function previewTables(
    parsedTables: Awaited<ReturnType<typeof parseFileInWorker>>,
    meta: { name: string; size: number },
    apiPull: boolean,
  ) {
    setTables(parsedTables);
    setFileMeta(meta);
    setFromApi(apiPull);
    const rowGuess = parsedTables.reduce((n, t) => n + t.rows.length, 0);
    const suggested = recommendedImportMode(rowGuess);
    setMode(suggested);
    const nextClose = apiPull ? false : closeMissing;
    if (apiPull) setCloseMissing(false);
    const next = await buildImportPreview({
      tables: parsedTables,
      fileName: meta.name,
      fileSize: meta.size,
      existing: existing.data ?? [],
      mode: suggested,
      closeMissing: nextClose,
      scanMonth: "",
    });
    setScanMonth(next.import.scanMonth);
    setPreview(next);
  }

  async function onFile(file: File | undefined) {
    setError(null);
    setPreview(null);
    setResult(null);
    if (!file) return;
    try {
      assertUploadConstraints(file);
      const parsedTables = await parseFileInWorker(file, setRowsRead);
      await previewTables(parsedTables, { name: file.name, size: file.size }, false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the file.");
    }
  }

  async function onSync() {
    setError(null);
    setPreview(null);
    setResult(null);
    setSyncing(true);
    setSyncProgress("Fetching scanner results…");
    try {
      if (scanner === "nessus" && !nessusRun) throw new Error("Choose a completed Nessus scan.");
      const pulled = await api.syncScanner(scanner, scanner === "nessus" ? nessusRun : undefined);
      setSyncProgress("Building the import preview…");
      const size = JSON.stringify(pulled.tables).length;
      await previewTables(pulled.tables, { name: pulled.fileName, size }, true);
      setRowsRead(pulled.tables.reduce((n, table) => n + table.rows.length, 0));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The scanner pull was incomplete. No changes were applied.");
    } finally {
      setSyncing(false);
      setSyncProgress("");
    }
  }

  async function rebuild(nextMode: ImportMode, nextClose: boolean, nextMonth: string) {
    if (!tables || !fileMeta) return;
    if (nextMonth && !/^\d{4}-\d{2}$/.test(nextMonth)) {
      setError("Use the format YYYY-MM.");
      return;
    }
    const next = await buildImportPreview({
      tables,
      fileName: fileMeta.name,
      fileSize: fileMeta.size,
      existing: existing.data ?? [],
      mode: nextMode,
      closeMissing: fromApi ? false : nextClose,
      scanMonth: nextMonth,
    });
    setPreview(next);
  }

  const changes = preview ? importChangeCount(preview) : 0;
  const tooMany = (preview?.import.rowCount ?? 0) > DEVICE_FINDING_LIMIT;
  const teamLine = useMemo(() => {
    if (!preview) return "";
    const counts = new Map<string, number>();
    for (const row of [...preview.buckets.new, ...preview.buckets.reopened]) {
      counts.set(row.AssignedTeam, (counts.get(row.AssignedTeam) ?? 0) + 1);
    }
    return [...counts.entries()].map(([team, n]) => `${team} ${n}`).join(" · ");
  }, [preview]);
  const selectedScanner = connections.data?.scanners.find((item) => item.id === scanner);
  const syncDisabledReason = !connections.data
    ? connections.error instanceof Error
      ? connections.error.message
      : "Checking scanner connections…"
    : !connections.data.actor.scanOwner
      ? "Only a scan owner can sync scanner findings."
      : selectedScanner && !selectedScanner.enabled
        ? selectedScanner.reason
        : "";

  const commit = useMutation({
    mutationFn: async () => {
      if (!preview) throw new Error("Nothing to import.");
      if (mode === "PER_DEVICE" && preview.import.rowCount > DEVICE_FINDING_LIMIT) {
        throw new Error("Too many rows to track one by one");
      }
      const actor = await identity.getCurrentUser();
      if (!actor) throw new Error("Sign in required.");
      const incompatible = incompatibleExistingKeys((existing.data ?? []).map((row) => row.FindingKey));
      if (incompatible.length) {
        throw new Error("Existing workbook keys are not compatible with this import. No rows were written.");
      }
      stopRef.current = false;
      setStopping(false);
      const commitResult = await repository.commitImport(preview, actor, {
        shouldStop: () => stopRef.current,
        onProgress: (done, total) => setProgress(total ? Math.round((done / total) * 100) : 100),
      });
      await recordImportHistory(api, actor, commitResult.appliedKeys, preview.import.fileName);
      return commitResult;
    },
    onSuccess: async (commitResult) => {
      setResult(
        `${commitResult.added} added · ${commitResult.updated} updated · ${commitResult.skipped} skipped (changed by someone else)`,
      );
      setToast(`Import finished: ${commitResult.added} added, ${commitResult.updated} updated`);
      await queryClient.invalidateQueries({ queryKey: ["findings"] });
      await queryClient.invalidateQueries({ queryKey: ["activity"] });
      await queryClient.invalidateQueries({ queryKey: ["support"] });
    },
  });

  return (
    <aside className="fixed inset-y-0 right-0 z-40 w-full max-w-[672px] overflow-y-auto border-l bg-white p-4 shadow-xl" role="dialog" aria-label="Import scan file">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-semibold">Import scan file</h2>
          <p className="text-sm text-zinc-600">Nessus, Tenable VM, CrowdStrike Spotlight or a sheet with host and vulnerability columns</p>
        </div>
        <button type="button" className="rounded-[8px] border px-2 py-1 text-sm hover:border-zinc-400 hover:bg-zinc-50" onClick={onClose}>
          Close
        </button>
      </div>
      <label
        className="mt-4 block cursor-pointer rounded-[8px] border border-dashed border-zinc-400 p-6 text-center hover:border-rose-400 hover:bg-rose-50"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void onFile(e.dataTransfer.files[0]);
        }}
      >
        Drop the scan file here or choose a file
        <input
          className="mt-2 block w-full text-sm"
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
      </label>
      <p className="mt-2 text-xs text-zinc-500">Accepts .xlsx and .xls up to 150 MB, and .csv up to 60 MB. The file is never sent anywhere else.</p>
      <section className="mt-4 rounded-[8px] border p-3">
        <h3 className="font-medium">Sync from scanner</h3>
        <p className="mt-1 text-sm text-zinc-600">Pull existing results only. CyberGuard does not start scans.</p>
        <label className="mt-2 block text-sm">
          Scanner
          <select
            className="mt-1 w-full rounded-[8px] border p-2 hover:border-zinc-400"
            value={scanner}
            onChange={(e) => setScanner(e.target.value as (typeof SCANNERS)[number]["id"])}
          >
            {SCANNERS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        {scanner === "nessus" ? (
          <label className="mt-2 block text-sm">
            Completed scan
            <select className="mt-1 w-full rounded-[8px] border p-2 hover:border-zinc-400" value={nessusRun} onChange={(e) => setNessusRun(e.target.value)}>
              <option value="">Choose a completed run</option>
              {(nessusRuns.data ?? []).map((run) => (
                <option key={run.id} value={run.id}>
                  {run.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {syncDisabledReason ? <p className="mt-2 text-sm text-zinc-600">{syncDisabledReason}</p> : null}
        <button
          type="button"
          className="mt-3 rounded-[8px] border px-3 py-1.5 text-sm hover:border-zinc-400 hover:bg-zinc-50 disabled:opacity-50"
          disabled={Boolean(syncDisabledReason) || syncing}
          onClick={() => void onSync()}
        >
          {syncing ? "Syncing…" : "Sync from scanner"}
        </button>
        {syncProgress ? <p className="mt-2 text-sm">{syncProgress}</p> : null}
      </section>
      {rowsRead > 0 ? <p className="mt-2 text-sm">{rowsRead} rows read</p> : null}
      {error ? (
        <p role="alert" className="mt-2 rounded-[8px] border border-red-300 bg-red-50 p-3">
          {error}
        </p>
      ) : null}

      {preview ? (
        <section className="mt-4 space-y-4">
          <fieldset>
            <legend className="font-medium">Track as</legend>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                type="radio"
                checked={mode === "PER_DEVICE"}
                disabled={tooMany}
                onChange={() => {
                  setMode("PER_DEVICE");
                  void rebuild("PER_DEVICE", closeMissing, scanMonth);
                }}
              />
              One row per device and vulnerability
            </label>
            <label className="mt-1 flex items-center gap-2 text-sm">
              <input
                type="radio"
                checked={mode === "GROUPED_BY_FIX"}
                onChange={() => {
                  setMode("GROUPED_BY_FIX");
                  void rebuild("GROUPED_BY_FIX", closeMissing, scanMonth);
                }}
              />
              One row per fix and team
            </label>
            {tooMany ? <p className="text-sm text-red-700">Too many rows to track one by one</p> : null}
          </fieldset>
          <label className="block text-sm">
            Scan month
            <input
              className="ml-2 rounded-[8px] border p-1 hover:border-zinc-400"
              value={scanMonth}
              onChange={(e) => {
                setScanMonth(e.target.value);
                void rebuild(mode, closeMissing, e.target.value);
              }}
            />
          </label>
          {fromApi ? (
            <p className="text-sm text-zinc-600">Close missing stays off for scanner sync. Only explicit fixed evidence can close a tracked item.</p>
          ) : (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={closeMissing}
                onChange={(e) => {
                  setCloseMissing(e.target.checked);
                  void rebuild(mode, e.target.checked, scanMonth);
                }}
              />
              Close items that are no longer reported
            </label>
          )}
          <ul className="grid grid-cols-2 gap-2 text-sm md:grid-cols-3">
            <li>New vulnerabilities: {preview.buckets.new.length}</li>
            <li>Reopened: {preview.buckets.reopened.length}</li>
            <li>Scanner verified: {preview.buckets.scannerVerified.length}</li>
            <li>Seen again: {preview.buckets.seenAgain.length}</li>
            <li>Unchanged: {preview.buckets.unchanged.length}</li>
            <li>New zero-days: {preview.buckets.newZeroDays.length}</li>
          </ul>
          {preview.buckets.errors.length ? (
            <ul className="space-y-1 text-sm text-amber-900">
              {preview.buckets.errors.slice(0, 8).map((item) => (
                <li key={`${item.rowNumber}-${item.message}`}>{item.message}</li>
              ))}
            </ul>
          ) : null}
          {teamLine ? <p className="text-sm">New and reopened by team: {teamLine}</p> : null}
          <ul className="space-y-1 text-sm">
            {preview.buckets.new.slice(0, 12).map((row) => (
              <li key={row.FindingKey}>
                {row.ZeroDay === "Yes" ? "New · zero-day" : "New"} · {row.Title}
              </li>
            ))}
            {preview.buckets.reopened.slice(0, 8).map((row) => (
              <li key={row.FindingKey}>Reopened · {row.Title}</li>
            ))}
            {preview.buckets.seenAgain.slice(0, 8).map((row) => (
              <li key={row.FindingKey}>Updated · {row.Title}</li>
            ))}
          </ul>
          {commit.isPending ? (
            <div>
              <div className="h-2 rounded bg-zinc-200">
                <div className="h-2 rounded bg-rose-600" style={{ width: `${progress}%` }} />
              </div>
              <button
                type="button"
                className="mt-2 text-sm underline hover:text-zinc-700"
                onClick={() => {
                  stopRef.current = true;
                  setStopping(true);
                }}
              >
                Stop after current row
              </button>
              {stopping ? <p className="text-xs text-zinc-500">Stopping after the current row…</p> : null}
            </div>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              className="rounded-[8px] bg-[oklch(0.42_0.17_25)] px-4 py-2 text-white hover:brightness-110 disabled:bg-zinc-400"
              disabled={commit.isPending}
              onClick={() => commit.mutate()}
            >
              {changes ? `Apply ${changes} changes` : "Nothing to change"}
            </button>
            <button
              type="button"
              className="rounded-[8px] border px-4 py-2 hover:border-zinc-400 hover:bg-zinc-50"
              onClick={() => {
                setPreview(null);
                setTables(null);
                setRowsRead(0);
                setFromApi(false);
              }}
            >
              Choose another file
            </button>
          </div>
          {toast ? (
            <p role="status" className="rounded-[8px] bg-green-50 p-2 text-sm text-green-900">
              {toast}
            </p>
          ) : null}
          {result ? (
            <div>
              <p>{result}</p>
              <div className="mt-2 flex gap-2">
                <button type="button" className="rounded-[8px] border px-3 py-1 hover:border-zinc-400 hover:bg-zinc-50" onClick={onClose}>
                  Done
                </button>
                <button
                  type="button"
                  className="rounded-[8px] border px-3 py-1 hover:border-zinc-400 hover:bg-zinc-50"
                  onClick={() => {
                    setPreview(null);
                    setResult(null);
                  }}
                >
                  Import another file
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </aside>
  );
}
