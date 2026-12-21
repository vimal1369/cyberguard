# Operations

## Local run

```bash
cd cyberguard
npm install
npm test
npm run dev
```

`npm run dev` starts the Vite app and the local integration API on `http://127.0.0.1:8787`. Open the printed Vite URL. Import a `.csv` / `.xlsx` / `.xls` file of at most 150 MB for Excel and 60 MB for CSV, or use **Sync from scanner** after the API is configured. Files stay in the browser. Vendor credentials stay on the API server.

If `clientId` and `tenantId` in `src/config/cyberguard.config.ts` are empty, sign-in uses a local engineer session. The local API accepts `Authorization: Bearer local` while `CYBERGUARD_ALLOW_LOCAL_AUTH` is not `0`.

## Integration API

The Azure Functions app in `server/` holds vendor calls, Key Vault secrets, and the PostgreSQL history store.

1. Register an Entra API app and set `CYBERGUARD_TENANT_ID`, `CYBERGUARD_API_CLIENT_ID`, and `CYBERGUARD_API_AUDIENCE`.
2. Set `CYBERGUARD_ALLOW_LOCAL_AUTH=0` outside local development.
3. List scan-owner and engineer emails in `CYBERGUARD_SCAN_OWNER_EMAILS` and `CYBERGUARD_ENGINEER_EMAILS`.
4. Put vendor secrets in Azure Key Vault (`TENABLE-ACCESS-KEY`, `TENABLE-SECRET-KEY`, `CROWDSTRIKE-CLIENT-ID`, `CROWDSTRIKE-CLIENT-SECRET`, `NESSUS-ACCESS-KEY`, `NESSUS-SECRET-KEY`, `SERVICENOW-PASSWORD`, `FRESHSERVICE-API-KEY`, `SERVAL-TOKEN`) and set `KEY_VAULT_URL`.
5. Set non-secret destinations on the server: Nessus URL and edition, CrowdStrike base URL, ServiceNow instance, Freshservice domain, Serval team ID.
6. Set `DATABASE_URL` to PostgreSQL. The API applies `server/db/migrations/001_history.sql` on startup.
7. Point the SPA at the API with `VITE_API_BASE` and, when using Entra, `apiScope` in `src/config/cyberguard.config.ts`.

Workbook reads and writes stay on the signed-in user's Microsoft Graph connection. The API checks that token before serving tenant workbook requests, and it checks tracker write access before ticket creation.

## Scanner sync

1. A scan owner opens Import and chooses **Sync from scanner**.
2. Choose Tenable VM, CrowdStrike Spotlight, or Nessus. Nessus also needs a completed run.
3. If Sync is disabled, the page shows why: missing credentials, unreachable host, refused keys, or a Nessus edition that cannot export results. File import stays available.
4. Review new and updated findings. **Close missing** stays off. Only explicit fixed evidence can close a tracked item.
5. Confirm to apply. Each applied run is audited. CyberGuard does not start scans and does not run a scheduled sync.

Tenable VM uses the vulnerability export job and chunk download. CrowdStrike Spotlight uses the combined vulnerabilities pages. Nessus reads a completed scan. A partial or failed pull is not applied.

## Tickets

An engineer opens an open finding, chooses ServiceNow, Freshservice, or Serval, reviews team, priority, due date, and remediation summary, then creates one ticket.

- The display number is stored in `TicketNumber`.
- Provider, remote ID, and verified link are stored as a typed `TICKET:` row on the hidden Support sheet.
- Legacy ticket numbers remain readable.
- The five-sheet export is unchanged except for the new **Created ticket** activity rows.
- Concurrent requests and retries reuse the same provider ticket. If the provider succeeds and the workbook save fails, retry links the same ticket.
- Unknown provider outcomes are searched before another create is sent.

Ticket history is stored in PostgreSQL (`finding_events`, `ticket_links`, `ticket_note_outbox`). Creation writes prior actions as internal notes. Later engineer actions are appended as internal notes. Excel Activity Log rows that already have a `FindingKey` are backfilled. Old import totals are not turned into per-finding history.

Reminders, automatic ticket creation, and ticket-to-finding status sync are out of scope.

## Monthly scan (production procedure)

1. Scan owner exports the scanner file or runs **Sync from scanner**.
2. Import scan, choose per-device or grouped-by-fix, and whether to close missing items. Close missing is available only for file import.
3. Review the plan (new / reopened / scanner verified / unchanged / potentially missing).
4. Confirm. A single `Imported scan` activity row is appended, and applied finding keys are written to the history store.
5. Engineers remediate P1 first; Allowed requires reason and compensating control.
6. Team leads export the five-sheet report.

## Restore / recovery

Excel writes are not all-or-nothing. On partial failure the UI reports which keys failed. Retry import; commit is idempotent by `FindingKey`. Do not add a third workbook table without approval.

If a ticket was created but the tracker was not updated, retry **Create ticket** on the same finding. The API returns the existing remote ticket so the workbook can be linked without a second create.

## Rollback of this app

Redeploy the previous Power Apps code-app build (`pa app push` of the last known-good `dist`). Workbook data is independent of the app bundle.

## Unverified tenant connections

Live SharePoint, Entra, Tenable, CrowdStrike, Nessus, ServiceNow, Freshservice, Serval, Key Vault, and PostgreSQL were not available in this workspace. Local tests cover auth denial, disabled connections, incomplete pulls, ticket adapters with mocked providers, retry-safe linking, and history backfill. Each live connection still needs a test tenant or instance check before production use.
