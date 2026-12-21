import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { seedActivity, seedFindings } from "@/integrations/persistence/seed";
import { buildReportBuffer, reportFileName } from "./exportReport";

describe("report export", () => {
  it("AT-18 writes the five required sheets", async () => {
    const buf = await buildReportBuffer(seedFindings(), seedActivity(), "Ada");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    expect(wb.worksheets.map((s) => s.name)).toEqual(["Summary", "Mitigated", "Allowed", "Open", "Activity log"]);
    expect(String(wb.getWorksheet("Summary")?.getRow(1).getCell(1).value)).toBe("CyberGuard vulnerability report");
    const openReported = wb.getWorksheet("Open")?.getRow(2).getCell(8).value;
    if (openReported) expect(openReported).toBeInstanceOf(Date);
  });

  it("adds a continuation section for truncated device lists without a sixth sheet", async () => {
    const findings = seedFindings();
    findings[0] = {
      ...findings[0]!,
      Status: "Open",
      IPAddress: "10.0.0.1 … +2 more",
      AffectedAssets: "3",
      Hostname: "3 devices",
    };
    const buf = await buildReportBuffer(findings, [], "Ada", [
      {
        FindingKey: findings[0]!.FindingKey,
        FullAffectedAssets: "3",
        FullIPAddress: "10.0.0.1, 10.0.0.2, 10.0.0.3",
        FullCVEList: findings[0]!.CVEList,
        JobTitle: "",
      },
    ]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    expect(wb.worksheets.map((s) => s.name)).toEqual(["Summary", "Mitigated", "Allowed", "Open", "Activity log"]);
    const open = wb.getWorksheet("Open");
    const values: string[] = [];
    open?.eachRow((row) => values.push(String(row.getCell(1).value ?? "")));
    expect(values).toContain("Full device lists");
  });

  it("uses the specified file name", () => {
    expect(reportFileName(new Date("2026-12-21T00:00:00"))).toBe("CyberGuard_Vulnerability_Report_2026-12-21.xlsx");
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
      titles.push(String(row.getCell(3).value ?? ""));
    });
    expect(titles.some((t) => t.startsWith("'="))).toBe(true);
  });
});
