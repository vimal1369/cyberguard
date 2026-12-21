import Papa from "papaparse";
import * as XLSX from "xlsx";
import { unzipSync, strFromU8 } from "fflate";
import { MAX_CSV_UPLOAD_BYTES, MAX_EXCEL_UPLOAD_BYTES } from "@/domain/models";
import type { ParsedTable } from "@/domain/parse-rows";

export function assertUploadConstraints(file: File | { name: string; size: number }): void {
  const name = file.name.toLowerCase();
  if (!name.endsWith(".csv") && !name.endsWith(".xlsx") && !name.endsWith(".xls")) {
    throw new Error("Choose an Excel (.xlsx, .xls) or CSV file.");
  }
  const excel = name.endsWith(".xlsx") || name.endsWith(".xls");
  const limit = excel ? MAX_EXCEL_UPLOAD_BYTES : MAX_CSV_UPLOAD_BYTES;
  if (file.size > limit) {
    throw new Error(excel ? "The file is larger than 150 MB." : "The file is larger than 60 MB.");
  }
  if (file.size === 0) {
    throw new Error("The file is empty.");
  }
}

function colIndex(cellRef: string): number {
  const letters = cellRef.replace(/\d+/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  const items = xml.match(/<si[\s\S]*?<\/si>/g) ?? [];
  for (const item of items) {
    const texts = [...item.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1] ?? ""));
    out.push(texts.join(""));
  }
  return out;
}

function parseSheetRows(xml: string, shared: string[], onRow?: (count: number) => void): string[][] {
  const rows: string[][] = [];
  const rowMatches = xml.match(/<row[\s\S]*?<\/row>/g) ?? [];
  for (const rowXml of rowMatches) {
    const cells: string[] = [];
    const cellMatches = rowXml.match(/<c[\s\S]*?(?:\/>|<\/c>)/g) ?? [];
    for (const cellXml of cellMatches) {
      const ref = cellXml.match(/\sr="([A-Z]+)\d+"/)?.[1] ?? "";
      const idx = ref ? colIndex(ref + "1") : cells.length;
      const type = cellXml.match(/\st="([^"]+)"/)?.[1] ?? "";
      let value = "";
      if (type === "inlineStr") {
        value = decodeXml(cellXml.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? "");
      } else {
        const raw = cellXml.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? "";
        value = type === "s" ? (shared[Number(raw)] ?? "") : decodeXml(raw);
      }
      while (cells.length < idx) cells.push("");
      cells[idx] = value;
    }
    rows.push(cells);
    onRow?.(rows.length);
  }
  return rows;
}

function tableFromMatrix(sheetName: string, matrix: string[][]): ParsedTable {
  const headers = (matrix[0] ?? []).map((header) => header.trim());
  const rows = matrix.slice(1).map((line) => {
    const out: Record<string, string> = {};
    headers.forEach((header, index) => {
      if (header) out[header] = line[index] ?? "";
    });
    return out;
  });
  return { sheetName, headers: headers.filter(Boolean), rows };
}

export async function parseXlsxStreaming(
  buffer: ArrayBuffer,
  onProgress?: (rowsRead: number) => void,
): Promise<ParsedTable[]> {
  const unzipped = unzipSync(new Uint8Array(buffer));
  const workbookXml = strFromU8(unzipped["xl/workbook.xml"] ?? new Uint8Array());
  const relsXml = strFromU8(unzipped["xl/_rels/workbook.xml.rels"] ?? new Uint8Array());
  const shared = unzipped["xl/sharedStrings.xml"]
    ? parseSharedStrings(strFromU8(unzipped["xl/sharedStrings.xml"]))
    : [];
  const sheets = [...workbookXml.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)];
  const rels = new Map(
    [...relsXml.matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"/g)].map((match) => [match[1]!, match[2]!]),
  );
  const tables: ParsedTable[] = [];
  let rowsRead = 0;
  for (const sheet of sheets) {
    const name = sheet[1] ?? "Sheet";
    const target = rels.get(sheet[2] ?? "") ?? "";
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
    const xmlBytes = unzipped[path] ?? unzipped[`xl/worksheets/${target.split("/").pop()}`];
    if (!xmlBytes) continue;
    const matrix = parseSheetRows(strFromU8(xmlBytes), shared, (count) => {
      rowsRead += 1;
      if (count % 500 === 0) onProgress?.(rowsRead);
    });
    tables.push(tableFromMatrix(name, matrix));
  }
  onProgress?.(rowsRead);
  return tables;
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

export async function parseWorkbookArrayBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  onProgress?: (rowsRead: number) => void,
): Promise<ParsedTable[]> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".csv")) {
    const text = new TextDecoder("utf-8").decode(buffer);
    const tables = parseCsvText(text);
    onProgress?.(tables[0]?.rows.length ?? 0);
    return tables;
  }
  if (lower.endsWith(".xlsx")) {
    try {
      return await parseXlsxStreaming(buffer, onProgress);
    } catch {
      // Fall through to SheetJS if the streaming reader cannot open the workbook.
    }
  }
  const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  if (!workbook.SheetNames.length) {
    throw new Error("The workbook has no worksheets.");
  }
  const tables = workbook.SheetNames.map((name) => sheetToTable(name, workbook.Sheets[name]!));
  onProgress?.(tables.reduce((sum, table) => sum + table.rows.length, 0));
  return tables;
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
