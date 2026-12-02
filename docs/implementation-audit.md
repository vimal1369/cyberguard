# Implementation audit

## Current architecture

React 19 + TypeScript (strict) + Vite 7 SPA under `cyberguard/`, structured as a Power Apps code app (Track A). Persistence is a `Repository` interface. Local development uses `LocalWorkbookRepository` (localStorage tables named like VulnTracker / ActivityLog). `ExcelOnlineRepository` is a non-operational adapter that returns an access error until connectors are consented.

## Phase 1 gaps vs live Power Apps app

| Area | This rebuild | Blocker |
|---|---|---|
| Microsoft 365 identity | Host context if present; otherwise local identity | Tenant host / Office 365 Users connector not tested |
| Excel Online workbook | Interface + error adapter | SharePoint site membership, DLP, first-run consent |
| UI pixel parity | Functional dashboard/import/detail/report | No screenshots of the live app were provided |
| 264,976-row / 13s benchmark | Synthetic in-memory bench via `scripts/bench-import.ts` (not CI) | No 12 MB sanitized Rapid7 file in repo |
| Excel Online pagination 500×40 | Constant enforced on local adapter | Connector behavior unverified |

## Credentials / permissions needed (not assumed)

- Power Platform environment with code apps enabled (`2c2e3cb9-5d15-e49d-b259-57837ca6ccd3` in source doc)
- App owner and data site owners
- Excel Online (Business) and Office 365 Users user consent
- Edit access to `https://persistentsystems.sharepoint.com/sites/cyberguard-29949c`

## Phase 2 / 3

Feature flags default false. ServiceNow and Defender modules throw if invoked. TicketNumber column reserved.
