/**
 * Optional benchmark: node --import tsx scripts/bench-import.ts
 * Not part of default test run. 13s is a reference from the requirements doc, not a pass/fail SLA.
 */
import type { ParsedTable } from "../src/domain/parse-rows.ts";
import { buildImportPreview } from "../src/features/imports/importEngine.ts";

const ROW_COUNT = 264_976;

function syntheticDeviceTable(rowCount: number): ParsedTable[] {
  const headers = ["Hostname", "Finding ID", "Title", "OS", "CVSS"];
  const rows = Array.from({ length: rowCount }, (_, i) => ({
    Hostname: `AVD-${String(i % 1_136).padStart(4, "0")}`,
    "Finding ID": `fix-${i % 114}`,
    Title: `Benchmark finding ${i % 114}`,
    OS: i % 3 === 0 ? "Ubuntu 22.04" : "Windows 11",
    CVSS: String(4 + (i % 5)),
  }));
  return [{ sheetName: "Vulns", headers, rows }];
}

const started = performance.now();
const tables = syntheticDeviceTable(ROW_COUNT);
const preview = await buildImportPreview({
  tables,
  fileName: "bench-synthetic.csv",
  fileSize: ROW_COUNT * 64,
  existing: [],
  mode: "GROUPED_BY_FIX",
  closeMissing: false,
});
const elapsedMs = performance.now() - started;
console.log(
  JSON.stringify(
    {
      rows: ROW_COUNT,
      groupedItems: preview.buckets.new.length,
      elapsedMs: Math.round(elapsedMs),
      format: preview.import.sourceFormat,
      note: "Compare elapsedMs to the ~13s read reference in the requirements doc.",
    },
    null,
    2,
  ),
);