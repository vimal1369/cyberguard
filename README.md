# CyberGuard

Phase 1 vulnerability import, routing, SLA, remediation and reporting app. Source requirements: CyberGuard Solution Details v1.0 (5 November 2026). Architecture: Power Apps code app (Track A) with persistence behind a repository interface.

## Local development

```bash
cd cyberguard
npm install
npm test
npm run dev
```

Open http://localhost:3000. This is a Next.js app: pages and the `/api` login and tracker routes run in the same process. You can **sign up as a company** (`/signup`), then copy the employee join link from Admin and share it (`/join/<token>`). People who open that link create their own employee account. Company admins can also add a user with a role and temporary password, or create a company-admin invite link.

To share users and tracker rows across browsers, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` and run `supabase/schema.sql` in the Supabase SQL editor. See `docs/operations.md`. Never put the `service_role` key in the app.

Local demo accounts (not Microsoft 365):

| Role | Email | Password |
|---|---|---|
| Admin | admin@cyberguard.local | ChangeMe!Admin1 |
| Company admin | admin@acme.example | ChangeMe!Company1 |
| Company employee | engineer@acme.example | ChangeMe!Employee1 |
| Other company admin | admin@globex.example | ChangeMe!Company1 |

Sessions last 8 hours (or until the tab is closed unless “keep me signed in” is checked). Each company’s findings are stored separately. Employees can remediate; only admins and company admins can import scans and manage users.

Scanner files are parsed in the browser. Nothing is uploaded to a third-party service. CyberGuard does not perform network scans.

## Production (tenant)

Requires a Power Platform environment with code apps enabled, Excel Online (Business) and Office 365 Users connectors, and Edit access to the SharePoint site that holds `CyberGuard_Data.xlsx`. See `docs/permissions.md` and `docs/operations.md`.

Phase 2 (ServiceNow, reminders, monthly flow) and Phase 3 (Defender, Dataverse, Power BI) stay feature-flagged and unimplemented until approved.

## Tests

`npm test` covers routing, severity/SLA, zero-day, trusted links, reconciliation, import mapping, concurrency conflicts, and the five-sheet Excel report.
