# Operations

## Local run

```bash
cd cyberguard
npm install
npm test
npm run dev
```

Open the printed Vite URL. Import a `.csv` / `.xlsx` / `.xls` file of at most 60 MB. Files stay in the browser.

## Monthly scan (production procedure)

1. Scan owner exports the scanner file.
2. Import scan, choose per-device or grouped-by-fix, and whether to close missing items.
3. Review the plan (new / reopened / scanner verified / unchanged / potentially missing).
4. Confirm. A single `Imported scan` activity row is appended.
5. Engineers remediate P1 first; Allowed requires reason and compensating control.
6. Team leads export the five-sheet report.

## Restore / recovery

Excel writes are not all-or-nothing. On partial failure the UI reports which keys failed. Retry import; commit is idempotent by `FindingKey`. Do not add a third workbook table without approval.

## Rollback of this app

Redeploy the previous Power Apps code-app build (`pa app push` of the last known-good `dist`). Workbook data is independent of the app bundle.

## Phase 2 / 3

Remain disabled until DLP exceptions, premium licences, and written approval exist. TicketNumber is reserved.
