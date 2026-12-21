# CyberGuard

Vulnerability scan, management and mitigation workspace. The dashboard follows `propmt.md` and the approved screenshot extras (Mitigated vulnerabilities tab and within-SLA summary).

## Local development

```bash
npm install
npm test
npm run dev
```

`npm run dev` starts the Next.js app and the same-origin integration API. If `clientId` and `tenantId` in `src/config/cyberguard.config.ts` are empty, sign-in uses a local engineer session and a browser workbook with **no sample data**. Import a scanner file, or sync from a configured scanner, to populate the tracker.

Scanner files stay in the browser. Excel (`.xlsx`, `.xls`) uploads may be up to **150 MB**. CSV uploads may be up to **60 MB**. Vendor credentials stay on the API server.

## Production (tenant)

1. Register an Entra app and put `tenantId`, `clientId` and `redirectUri` in `src/config/cyberguard.config.ts`.
2. Grant delegated `User.Read`, `Files.ReadWrite.All` and `Sites.Read.All`.
3. Give engineers Edit access to the SharePoint site that holds `CyberGuard_Data.xlsx`.
4. Excel Online (Business) is not supported for Power Apps code apps, so this build uses delegated Microsoft Graph against the same workbook.

On-demand scanner sync and manual ticket creation use the same-origin Next.js API. Apply `npm run migrate` when `DATABASE_URL` is set. Reminders, scheduled sync, and Phase 3 (Defender) stay out of scope.

## Tests

`npm test` covers routing, severity/SLA, zero-day, trusted links, reconciliation, import mapping, concurrency conflicts, upload limits, and the five-sheet Excel report.
