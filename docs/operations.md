# Operations

## Local run

```bash
cd cyberguard
npm install
npm test
npm run dev
```

`npm run dev` starts the Next.js app and the same-origin integration API. Open the printed URL, usually `http://localhost:3000`. Import a `.csv` / `.xlsx` / `.xls` file of at most 150 MB for Excel and 60 MB for CSV, or use **Sync from scanner** after the API is configured. Files stay in the browser. Vendor credentials stay on the server.

If `clientId` and `tenantId` in `src/config/cyberguard.config.ts` are empty, sign-in uses a local engineer session. The local API accepts `Authorization: Bearer local` while `CYBERGUARD_ALLOW_LOCAL_AUTH` is not `0`. `next start` runs as production, so local sign-in there needs `CYBERGUARD_ALLOW_LOCAL_AUTH=1`.

## Integration API

The Next.js Node.js route in `app/api/[[...path]]/route.ts` holds vendor calls, optional Key Vault secrets, and the PostgreSQL history store.

1. Register an Entra API app and set `CYBERGUARD_TENANT_ID`, `CYBERGUARD_API_CLIENT_ID`, and `CYBERGUARD_API_AUDIENCE`.
2. Set `CYBERGUARD_ALLOW_LOCAL_AUTH=0` outside local development. Production also requires a configured workbook ID, not `local-workbook`.
3. List scan-owner and engineer emails in `CYBERGUARD_SCAN_OWNER_EMAILS` and `CYBERGUARD_ENGINEER_EMAILS`.
4. Put vendor secrets in Azure Key Vault (`TENABLE-ACCESS-KEY`, `TENABLE-SECRET-KEY`, `CROWDSTRIKE-CLIENT-ID`, `CROWDSTRIKE-CLIENT-SECRET`, `NESSUS-ACCESS-KEY`, `NESSUS-SECRET-KEY`, `SERVICENOW-PASSWORD`, `FRESHSERVICE-API-KEY`, `SERVAL-TOKEN`) and set `KEY_VAULT_URL` when the host can use managed identity. Otherwise set the same secrets as server environment variables.
5. Set non-secret destinations on the server: Nessus URL and edition, CrowdStrike base URL, ServiceNow instance, Freshservice domain, Serval team ID.
6. Set `DATABASE_URL` to PostgreSQL and run `npm run migrate` before serving traffic. The API does not apply `server/db/migrations/001_history.sql` on each cold start.
7. Keep the browser on same-origin `/api`. When using Entra, set `apiScope` in `src/config/cyberguard.config.ts`.

Workbook reads and writes stay on the signed-in user's Microsoft Graph connection. The API checks that token before serving tenant workbook requests, and it checks tracker write access before ticket creation.

Scanner pulls stop at `CYBERGUARD_SYNC_TIMEOUT_MS` (default 55 seconds) and at the host request limit. A timed-out or partial pull is not applied. The Next.js route currently allows 60 seconds. Raise both limits only if the host supports a longer request. Private Nessus instances must be reachable from the Next.js server; if they are not, Sync stays disabled and file import remains available.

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

Redeploy the previous Next.js build. Workbook data is independent of the app bundle.

## Unverified tenant connections

Live SharePoint, Entra, Tenable, CrowdStrike, Nessus, ServiceNow, Freshservice, Serval, Key Vault, and PostgreSQL were not available in this workspace. Local tests cover auth denial, disabled connections, incomplete pulls, ticket adapters with mocked providers, retry-safe linking, and history backfill. Each live connection still needs a test tenant or instance check before production use. Confirm that the Next.js host can finish Tenable exports within its request limit and can reach any private Nessus instance.
