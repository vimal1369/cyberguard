import Papa from "papaparse";
import * as XLSX from "xlsx";
import { MAX_UPLOAD_BYTES } from "@/domain/models";
import type { ParsedTable } from "@/domain/parse-rows";

export interface ParseFileResult {
  tables: ParsedTable[];
  progress: number;
}

export function assertUploadConstraints(file: File | { name: string; size: number }): void {
  const name = file.name.toLowerCase();
  if (!name.endsWith(".csv") && !name.endsWith(".xlsx") && !name.endsWith(".xls")) {
    throw new Error("Choose a .xlsx, .xls or .csv file.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Files larger than 60 MB are not accepted.");
  }
  if (file.size === 0) {
    throw new Error("The file is empty.");
  }
}

function sheetToTable(name: string, sheet: XLSX.WorkSheet): ParsedTable {
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
  const headers = rows.length
    ? Object.keys(rows[0] ?? {})
    : ((XLSX.utils.sheet_to_json(sheet, { header: 1 })[0] as string[] | undefined) ?? []);
  return {
    sheetName: name,
    headers,
    rows: rows.map((row) => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) out[k] = v == null ? "" : String(v);
      return out;
    }),
  };
}

export async function parseWorkbookArrayBuffer(buffer: ArrayBuffer, fileName: string): Promise<ParsedTable[]> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".csv")) {
    const text = new TextDecoder("utf-8").decode(buffer);
    return parseCsvText(text);
  }
  const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  if (!workbook.SheetNames.length) {
    throw new Error("The workbook has no worksheets.");
  }
  return workbook.SheetNames.map((name) => sheetToTable(name, workbook.Sheets[name]!));
}

export function parseCsvText(text: string): ParsedTable[] {
  if (!text.trim()) throw new Error("The file is empty.");
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  if (parsed.errors.length && !parsed.data.length) {
    throw new Error(`Malformed CSV: ${parsed.errors[0]?.message ?? "parse error"}`);
  }
  const headers = parsed.meta.fields ?? [];
  return [
    {
      sheetName: "csv",
      headers,
      rows: parsed.data.map((row) => {
        const out: Record<string, string> = {};
        for (const h of headers) out[h] = row[h] ?? "";
        return out;
      }),
    },
  ];
}
