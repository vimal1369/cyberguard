# Implementation audit

## Tenant validation

Live SharePoint / Microsoft 365 access was not available in this workspace (`pac`, `az` and tenant credentials were absent). The Graph Excel adapter and MSAL sign-in are implemented, but acceptance checks 1 and 8 still need a test site, app registration and user consent.

Scanner and ticket vendor sandboxes were also unavailable. The integration API, connection checks, on-demand sync, and ServiceNow / Freshservice / Serval adapters are implemented and covered by local mocked tests. Live connection checks remain open.

## Local vs tenant

| Capability | Status |
|---|---|
| Dashboard, detail sheet, import sheet, export | Implemented |
| Local workbook without sample data | Used when Microsoft 365 is not configured |
| Delegated Graph workbook adapter | Implemented; unverified against the live site |
| Excel upload 150 MB / CSV 60 MB | Implemented |
| Next.js App Router UI and same-origin API | Implemented on the `nextjs-migration` branch |
| Entra-protected integration API | Implemented; local Bearer auth used when tenant IDs are empty |
| Azure Key Vault secret load | Implemented; unused until `KEY_VAULT_URL` is set |
| PostgreSQL finding history and ticket outbox | Implemented; in-memory store used when `DATABASE_URL` is empty |
| On-demand Tenable VM, CrowdStrike Spotlight, Nessus sync | Implemented; live vendor tenants unverified |
| Nessus Essentials / unreachable instance | Sync disabled with a reason; file import remains available |
| Manual ServiceNow, Freshservice, Serval ticket create | Implemented; live providers unverified |
| Ticket retry, Support-sheet link, Created ticket audit | Implemented |
| Continuous internal ticket notes from DB history | Implemented |
| Phase 3 Defender / Dataverse | Out of scope |

## Gaps

- Confirm tenant DLP allows the Next.js host outbound calls to each vendor.
- Confirm Nessus edition, network path from the Next.js host, and API key permissions.
- Confirm Tenable exports finish within the host request limit.
- Confirm each ticket provider's sandbox can create a ticket and an internal note.
- Confirm Entra app roles or the configured scan-owner / engineer email lists in the target tenant.
