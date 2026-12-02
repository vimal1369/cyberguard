import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppServices } from "@/app/services";
import { assertUploadConstraints, parseWorkbookArrayBuffer } from "@/workers/parseFile";
import { buildImportPreview, errorsCsv } from "./importEngine";
import type { ImportMode, ImportPreview } from "@/domain/models";
import { recommendedImportMode } from "@/domain/grouping";

export function ImportPage() {
  const { repository, identity } = useAppServices();
  const queryClient = useQueryClient();
  const existing = useQuery({ queryKey: ["findings", "import"], queryFn: () => repository.listFindings() });
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mode, setMode] = useState<ImportMode>("PER_DEVICE");
  const [closeMissing, setCloseMissing] = useState(false);
  const [tables, setTables] = useState<Awaited<ReturnType<typeof parseWorkbookArrayBuffer>> | null>(null);
  const [fileMeta, setFileMeta] = useState<{ name: string; size: number } | null>(null);

  async function onFile(file: File | undefined) {
    setError(null);
    setPreview(null);
    if (!file) return;
    try {
      assertUploadConstraints(file);
      setProgress(15);
      const buffer = await file.arrayBuffer();
      setProgress(45);
      const parsedTables = await parseWorkbookArrayBuffer(buffer, file.name);
      setTables(parsedTables);
      setFileMeta({ name: file.name, size: file.size });
      const rowGuess = parsedTables.reduce((n, t) => n + t.rows.length, 0);
      const suggested = recommendedImportMode(rowGuess);
      setMode(suggested);
      setProgress(70);
      const next = await buildImportPreview({
        tables: parsedTables,
        fileName: file.name,
        fileSize: file.size,
        existing: existing.data?.findings ?? [],
        mode: suggested,
        closeMissing,
      });
      setPreview(next);
      setProgress(100);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the file.");
      setProgress(0);
    }
  }

  async function rebuild(nextMode: ImportMode, nextClose: boolean) {
    if (!tables || !fileMeta) return;
    const next = await buildImportPreview({
      tables,
      fileName: fileMeta.name,
      fileSize: fileMeta.size,
      existing: existing.data?.findings ?? [],
      mode: nextMode,
      closeMissing: nextClose,
    });
    setPreview(next);
  }

  const commit = useMutation({
    mutationFn: async () => {
      if (!preview) throw new Error("Nothing to import.");
      const actor = await identity.getCurrentUser();
      if (!actor) throw new Error("Sign in required.");
      return repository.commitImport(preview, actor);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["findings"] });
      await queryClient.invalidateQueries({ queryKey: ["activity"] });
    },
  });

  function downloadErrors() {
    if (!preview) return;
    const blob = new Blob([errorsCsv(preview)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cyberguard-import-errors.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold">Import scan</h2>
      <p className="max-w-3xl text-stone-700">
        The file is read in this browser and is not sent to a third-party service. CyberGuard does not run network scans.
        Supported types: .xlsx, .xls, .csv up to 60 MB.
      </p>
      <label htmlFor="import-file" className="block">
        <span className="text-sm font-medium">Scanner export</span>
        <input
          id="import-file"
          className="mt-2 block w-full rounded border border-stone-400 bg-white p-2"
          type="file"
          accept=".xlsx,.xls,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
      </label>
      {progress > 0 && progress < 100 ? <p>Reading file… {progress}%</p> : null}
      {error ? (
        <p role="alert" className="rounded border border-red-300 bg-red-50 p-3">
          {error}
        </p>
      ) : null}

      {preview ? (
        <section className="space-y-4 rounded-lg border border-stone-300 bg-white p-4">
          <h3 className="font-semibold">Import plan</h3>
          <p className="text-sm text-stone-600">
            Detected format: {preview.import.sourceFormat}. Mapped columns:{" "}
            {Object.entries(preview.import.mapping)
              .map(([k, v]) => `${k}←${v}`)
              .join(", ") || "none"}
            .
          </p>
          <div className="flex flex-wrap gap-4">
            <label htmlFor="import-mode">
              Tracking mode
              <select
                id="import-mode"
                className="ml-2 rounded border p-1"
                value={mode}
                onChange={(e) => {
                  const next = e.target.value as ImportMode;
                  setMode(next);
                  void rebuild(next, closeMissing);
                }}
              >
                <option value="PER_DEVICE">Per device</option>
                <option value="GROUPED_BY_FIX">Grouped by fix and team</option>
              </select>
            </label>
            <label htmlFor="import-close-missing" className="flex items-center gap-2">
              <input
                id="import-close-missing"
                type="checkbox"
                checked={closeMissing}
                onChange={(e) => {
                  setCloseMissing(e.target.checked);
                  void rebuild(mode, e.target.checked);
                }}
              />
              Close items not in this scan as Scanner verified (requires consistent scan scope)
            </label>
          </div>
          <ul className="grid gap-2 sm:grid-cols-3">
            <li>New: {preview.buckets.new.length}</li>
            <li>Reopened: {preview.buckets.reopened.length}</li>
            <li>Unchanged: {preview.buckets.unchanged.length}</li>
            <li>Potentially missing: {preview.buckets.potentiallyMissing.length}</li>
            <li>Scanner verified (if closing): {preview.buckets.scannerVerified.length}</li>
            <li>Validation issues: {preview.buckets.errors.length}</li>
          </ul>
          {preview.buckets.errors.length ? (
            <button type="button" className="text-sm underline" onClick={downloadErrors}>
              Download validation errors
            </button>
          ) : null}
          {closeMissing ? (
            <p className="text-sm text-amber-900">
              Absence from an incomplete scan is not proof of remediation. Confirm this file covers the same scope as the
              last import before closing missing items.
            </p>
          ) : null}
          <button
            type="button"
            className="rounded bg-teal-800 px-4 py-2 text-white disabled:bg-stone-400"
            disabled={commit.isPending}
            onClick={() => commit.mutate()}
          >
            {commit.isPending ? "Writing tracker…" : "Confirm import"}
          </button>
          {commit.isSuccess ? <p>Import recorded. Tracker updated.</p> : null}
          {commit.isError ? (
            <p role="alert" className="text-red-700">
              {commit.error instanceof Error ? commit.error.message : "Import failed. Nothing was claimed written."}
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
