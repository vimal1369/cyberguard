import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { seedActivity, seedFindings } from "@/integrations/persistence/seed";
import { buildReportBuffer } from "./exportReport";

describe("report export", () => {
  it("AT-18 writes the five required sheets", async () => {
    const buf = await buildReportBuffer(seedFindings(), seedActivity());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    expect(wb.worksheets.map((s) => s.name)).toEqual([
      "Summary",
      "Mitigated",
      "Allowed",
      "Open",
      "Activity log",
    ]);
    const total = wb.getWorksheet("Summary")?.getRow(3).getCell(2).value;
    expect(String(total)).toBe(String(seedFindings().length));
  });

  it("prefixes formula-like cells", async () => {
    const findings = seedFindings();
    findings[0] = { ...findings[0]!, Title: "=cmd|'/c calc'!A1" };
    const buf = await buildReportBuffer(findings, []);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const open = wb.getWorksheet("Open");
    const titles: string[] = [];
    open?.eachRow((row, n) => {
      if (n === 1) return;
      titles.push(String(row.getCell(7).value ?? ""));
    });
    expect(titles.some((t) => t.startsWith("'="))).toBe(true);
  });
});
