# Architecture decisions

## Track

**Track A (Power Apps code app)** is the required fidelity baseline from CyberGuard Solution Details v1.0.

This repository is a Next.js (App Router) React app. Pages and the `/api` routes run in one process so Vercel can host login and the tracker together. It can still be initialized with Power Apps CLI (`pac code init` / `pa app init`) when a tenant environment is available. Persistence is behind a `Repository` interface so Excel Online can be swapped for Dataverse later.

**Track B (Next.js + PostgreSQL) was not selected.** Hosted persistence is **Supabase Postgres + Auth** when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set. Without those values the app still uses the in-browser directory. Do not put the Supabase `service_role` key in the Vite app.

## What is implemented locally vs tenant-bound

| Capability | Status |
|---|---|
| Domain rules, import, reconciliation, dashboard, Excel report | Implemented and unit tested |
| Browser-local workbook (`localStorage`) | Used when Supabase env vars are missing (tests / offline) |
| Supabase users, companies, findings, activity | Used when URL + anon key are set; RLS isolates companies |
| Excel Online (Business) adapter | Scaffolded; not claimed working until connector consent is tested |
| Office 365 Users identity | Scaffolded; local or Supabase identity used when Power Apps host is absent |
| SharePoint site membership check | Scaffolded; returns an actionable error when not connected |
| Phase 2 ServiceNow / reminders / monthly flow | Feature-flagged, not implemented |
| Phase 3 Defender / Dataverse / Power BI | Feature-flagged, not implemented |

## Grouped finding keys

The source document does not specify the hash algorithm. CyberGuard uses:

- Canonical string: `teamCode|productFamily|fixIdentity`
- `fixIdentity`: scanner finding ID if present, else sorted CVE list, else normalized title
- `productFamily`: product name with version tokens stripped
- Hash: SHA-256 of UTF-8 canonical string, first 12 hex characters
- Key: `FIX-<hash>-<SRV|END|VM|TRI>`

Device keys: `{NORMALIZED_HOSTNAME}__{FINDINGID}`.

Do not import live production data until this algorithm is accepted by the scan owner.

## Severity precedence

1. Worksheet name that is a severity label (for example `Critical Vul`)
2. Scanner severity column
3. CVSS fallback: ≥9 Critical, ≥7 High, ≥4 Medium, else Low

## Missing findings

Optional closure of items no longer reported is **off by default**. Absence from a scan is never treated as proof of remediation without the scan owner's explicit import toggle.

## SLA dates

Calendar days, not business days. Time stamps stored as ISO-8601 with UTC offset. Display format: `dd MMM yyyy` (example `05 Nov 2026`). Due dates for imported items use the reported (first seen) date as the SLA start. Manual zero-day flag uses the action date as the start.

## Concurrency

Optimistic compare on `UpdatedOn`. Excel is not atomic; conflicts surface for refresh/retry. Never silent overwrite.
