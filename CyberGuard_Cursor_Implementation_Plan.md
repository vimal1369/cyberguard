# CyberGuard — Cursor Implementation Plan

> Source: **CyberGuard: Solution Details and Requirements v1.0 (5 November 2026)**. This plan is for building a new implementation with feature parity. It does not assume access to the existing Power Apps source. Preserve the documented behavior unless a change is explicitly approved.

## 0. Cursor agent operating instructions

You are the lead engineer implementing CyberGuard. Work in small, testable increments. Before coding each task, inspect the repository, describe the files to change, and identify missing credentials, licenses, tenant permissions, or product decisions. Do not invent access or claim integrations work without testing them. Implement the documented Phase 1 first; keep Phase 2 and 3 behind feature flags. Use strict TypeScript, typed schemas, automated tests, accessible UI, and clear error handling. Never hardcode credentials or transmit scanner exports to third-party services. Do not run scans against external environments.

For each task: (1) inspect code, (2) propose concise approach, (3) implement, (4) run lint/typecheck/tests, (5) report changed files and outstanding blockers, (6) stop at any approval boundary. Do not implement all phases in one huge change.

## 1. Scope and non-goals

### Phase 1 — feature parity with delivered solution
- Upload `.xlsx`, `.xls`, `.csv` files up to 60 MB; parse locally in browser with streaming/chunking where possible.
- Recognize Nessus/Tenable, CrowdStrike, Rapid7 InsightVM-style, unified and generic exports using configurable column mappings.
- Normalize device names, OS, severities and identifiers; flag conflicting hostname/OS evidence.
- Route findings to Server, Endpoint, Virtual Machine, or Unassigned.
- Track per device up to 5,000 findings; for larger files group by fix and team. Provide an explicit import mode selection.
- Preview reconciliation: new, reopened, scanner-verified, unchanged, and optional closure of no-longer-reported items.
- Apply documented severity, P1–P3, SLA, zero-day, and status rules.
- Provide product-specific fix guidance and trusted vendor/government references.
- Engineer actions: Mitigated, Allowed (mandatory reason + compensating control), Reopened, zero-day flag/unflag.
- Dashboard, filters, grouping, activity feed and five-sheet Excel report.
- Sign in with work Microsoft 365 identity; audit actions and store data within approved tenant infrastructure.

### Phase 2 — pending approval
ServiceNow ticket creation/update, zero-day escalation, automated reminders, scheduled monthly workflow.

### Phase 3 — pending approval
Microsoft Defender Vulnerability Management feed, Dataverse migration, Power BI view, authorized client onboarding.

### Explicit non-goals
- CyberGuard does **not** itself perform vulnerability/network scans.
- No external client scanning without signed authorization and scoped permissions.
- No automatic exploitation, patch deployment or arbitrary remote commands.
- No fabricated remediation steps, CVE identifiers, or claims that a scanner verified a fix.

## 2. Architecture decision gate (must resolve before implementation)

The source specifies a **Power Apps code app built with React/TypeScript**, Microsoft 365 login, **Excel Online (Business)** and **Office 365 Users** connectors, with `CyberGuard_Data.xlsx` in a restricted SharePoint site. This is the **required fidelity baseline**.

**Track A — source-faithful (default):** Power Apps code app + approved connectors + Excel workbook on SharePoint. Validate current Power Apps code-app SDK, tenant restrictions and publishing workflow against the actual environment before scaffolding. Browser reads the scanner file; connector-mediated access updates the workbook. Avoid assuming Graph API permissions are available.

**Track B — optional custom web app (only if explicitly approved):** React/Next.js + Microsoft Entra ID authentication + server API + PostgreSQL, with a documented migration and permission model. This is an architectural change, **not** what the requirements document specifies. Do not silently select it.

**Decision needed:** Confirm Track A vs B, tenant access, repository, deployment permissions, and whether matching the existing UI is required. Remaining plan assumes Track A and isolates persistence behind interfaces for later Dataverse migration.

## 3. Proposed repository layout

```text
cyberguard/
  src/
    app/                 # app bootstrap, auth, routing, providers
    components/          # shared accessible UI
    features/
      dashboard/
      imports/
      findings/
      remediation/
      activity/
      reports/
      admin/
    domain/
      models.ts
      schemas.ts
      severity.ts
      routing.ts
      grouping.ts
      reconciliation.ts
      zero-day.ts
      trusted-links.ts
    integrations/
      identity/
      persistence/
        repository.ts    # interface
        excel-online.ts  # Phase 1 adapter
        dataverse.ts     # Phase 3 placeholder
      servicenow/        # Phase 2 feature-flagged
      defender/          # Phase 3 feature-flagged
    workers/             # optional browser parsing worker
    test/fixtures/
  docs/
    decisions.md
    mappings.md
    permissions.md
    operations.md
    security.md
  .env.example           # names only, never real secrets
```

Use existing repository conventions if present. Verify compatibility with the official Power Apps code-app build system before introducing tooling.

## 4. Data model and contracts

### 4.1 Excel tables (source schema)

**VulnTracker (37 columns):**
`FindingKey, ScanMonth, Hostname, IPAddress, OperatingSystem, DeviceType, AssignedTeam, FindingID, Title, Product, Severity, CVSS, ExploitAvailable, ZeroDay, Priority, Sources, ReportedDate, LastSeen, DueDate, Status, MitigatedDate, MitigatedBy, AllowedDate, AllowedBy, AllowedReason, TicketNumber, MitigationSteps, ReferenceLink, DataNote, AffectedAssets, CVEList, RiskTypes, MitigatedAt, MitigatedByEmail, AllowedAt, AllowedByEmail, UpdatedOn`.

**ActivityLog (10 columns):**
`Timestamp, Engineer, EngineerEmail, Action, FindingKey, Title, Team, Severity, Devices, Details`.

Keep names and types aligned with the existing workbook. Store timestamps with UTC offsets. Preserve imported dates separately from action timestamps. Keep `TicketNumber` reserved for Phase 2.

### 4.2 Domain types
- `Finding`: typed record matching VulnTracker, including validation errors and data-quality notes.
- `Activity`: immutable append-only audit event with actor identity and timestamp.
- `ScanImport`: source format, scan month, file fingerprint, row counts, grouping mode and reconciliation preview.
- `ImportPreview`: `new`, `reopened`, `scannerVerified`, `unchanged`, `potentiallyMissing`, `errors`.
- `RemediationAction`: `MITIGATE | ALLOW | REOPEN | FLAG_ZERO_DAY | UNFLAG_ZERO_DAY`.
- `Repository`: `listFindings`, `getFinding`, `previewImport`, `commitImport`, `updateFinding`, `appendActivity`, `listActivity`.

**Key rules:** Device-level key `HOST__FINDINGID`; grouped key `FIX-<hash>-<team code>` with team codes `SRV`, `END`, `VM`, `TRI`. Define deterministic normalization and hashing with golden tests. Exact hash algorithm and equivalence rules are not specified in the document: confirm or document the chosen implementation before importing live data.

### 4.3 Persistence and concurrency
- Workbook must contain exactly named `VulnTracker` and `ActivityLog` tables.
- Paginate reads in batches of 500; documented limit is 40 pages / 20,000 tracker rows.
- Implement optimistic conflict detection using `UpdatedOn` plus an explicit concurrency strategy; timestamp-only compare is not guaranteed atomic in Excel. Surface conflicts and allow refresh/retry, never silently overwrite.
- Batch writes cautiously with backoff, throttling handling, partial-failure reporting, and import recovery strategy.
- For multi-row imports, design idempotent commit and a resumable import ledger (may require an additional approved storage location; if the workbook schema must remain exactly two tables, do not add one without approval).
- Record a single import audit summary after successful reconciliation; avoid claiming all-or-nothing transactions on Excel.

## 5. Business rules — implement as pure tested functions

### 5.1 Device classification, first matching rule wins
1. Hostname starts with `AVD` or `RDS` -> `Virtual Machine` team.
2. OS contains `Server`, `Linux`, `Ubuntu`, `Red Hat`, `RHEL`, `CentOS`, `Debian`, `SUSE` -> `Server` team.
3. OS is Windows 10, Windows 11 or macOS -> `Workstation` / `Endpoint` team.
4. Otherwise -> `Unknown` / `Unassigned` for manual triage.

When `DB-` or `APP-` hostname runs client OS, or `WS-` hostname runs Windows Server, add a data note and let OS decide the team. Clarify precedence between the AVD/RDS rule and conflict cases before finalizing tests.

### 5.2 Severity, priority and due dates
| Classification | Priority | SLA |
|---|---|---|
| Zero-day (any severity) | P1 High | 2 days |
| Critical | P1 High | 7 days |
| High | P1 High | 30 days |
| Medium | P2 Medium | 90 days |
| Low | P3 Low | 180 days |

CVSS fallback: >=9 Critical, >=7 High, >=4 Medium, otherwise Low. Severity-named worksheet may set severity. Document precedence when scanner label, sheet label and CVSS disagree. Store due-date basis and test calendar/time-zone boundaries.

### 5.3 Zero-day and status
- Source-specific rule: auto-flag zero-day if CVE exists, public exploit exists, and scanner reports no vendor fix. This is the **document's operational rule**, not a universal definition of zero-day.
- Manual flag/unflag must write activity; flag sets P1 and due date two days from current date; unflag restores normal SLA based on reported date.
- Statuses: `Open`, `Mitigated`, `Allowed`. `Allowed` requires business reason and compensating control. `Reopen` clears previous mitigation/allow fields.
- A later scan that reports a previously mitigated item reopens it; a later scan that confirms disappearance may mark it `Mitigated` by `Scanner verified`, according to selected import policy.
- Never equate absence from an incomplete scan with proof of remediation. Require scan scope consistency and explicit confirmation before optional closure.

### 5.4 Trusted guidance
- Allowlist includes NIST NVD, CVE.org, CISA, FIRST, Microsoft/MSRC, Mozilla/Firefox, Chrome Enterprise/Google, TeamViewer, Zscaler, Node.js, PostgreSQL, Oracle, Azul and Apache domains specified in source.
- Parse and validate URLs by hostname, HTTPS scheme and subdomain boundary; prevent lookalike domains and unsafe protocols.
- Build product catalog for observed products and provide target version, steps, download/reference link, CVE links and plain-language risk.
- Unknown product fallback: scanner solution text plus trusted NVD references; label uncertainty and never invent versions.

## 6. Detailed implementation backlog

### Sprint 0 — discovery and foundations
**Tasks**
- Inspect repository, available Power Apps code-app SDK, tenant policies, permissions and build pipeline.
- Confirm app owner, site owners, approved SharePoint location, existing workbook and access rules.
- Capture screenshots of existing application only if provided or access granted; do not assume UI parity otherwise.
- Define supported scanner fixtures and obtain sanitized samples for each format.
- Confirm workbook write limits, connector behavior, concurrency and deployment method.
- Add formatting, linting, strict TypeScript, unit test framework, CI checks and feature flags.

**Done when:** app shell builds, tests run, permissions/dependencies documented, architecture decision signed off.

### Sprint 1 — identity, navigation and persistence
**Tasks**
- Integrate approved Microsoft 365 identity connection and retrieve signed-in user's name/email/job title.
- Build dashboard shell, navigation, loading/empty/error states, role-aware UI affordances.
- Implement Excel Online repository with typed row mapping, pagination and retry logic.
- Check both app-sharing and SharePoint membership; display actionable access error.
- Seed sanitized test workbook with exact table names.
- Write tests for row mapping, 500-row pagination, permission failure and concurrent edit conflict.

**Done when:** authorized user can load findings and actor identity is correctly captured; unauthorized user cannot access data.

### Sprint 2 — import parser and normalization
**Tasks**
- Browser-side file picker with extension and 60 MB validation.
- Read `.csv`, `.xlsx`, `.xls` with browser-compatible parsers; use worker/chunking and progress feedback to avoid freezing UI.
- Detect supported scanner layouts from header signatures; expose mapping preview and generic manual mapping fallback.
- Normalize hostname, IP, OS, severity, CVSS, exploit status, finding IDs, product/version, CVEs, dates and source.
- Flag invalid/missing fields, duplicate rows and hostname/OS conflicts; offer downloadable validation errors.
- Write fixtures and unit tests for every scanner format, malformed CSV, empty file, huge file, duplicate keys and date formats.

**Done when:** sanitized sample scans parse deterministically, with clear counts and no unapproved external uploads.

### Sprint 3 — routing, grouping and reconciliation
**Tasks**
- Implement device routing and conflicting-name notes.
- Implement per-device and grouped-by-fix/team modes; default grouping above 5,000 device findings.
- Define stable fix equivalence and keys; include affected device count, asset list and CVE aggregation.
- Compare incoming scan against existing tracker: new, reopened, scanner verified, unchanged and potentially absent.
- Build import preview with count summary, changed records, errors, mode and optional close-missing toggle.
- Implement safe, idempotent import commit with progress and failure recovery.
- Append `Imported scan` audit event with summary.

**Done when:** repeat import is idempotent, recurring vulnerabilities reopen, and optional closures require confirmation.

### Sprint 4 — prioritization and fix intelligence
**Tasks**
- Implement CVSS fallback, severity mapping, P1/P2/P3 and SLA date calculation.
- Implement zero-day auto/manual rules and correct due-date recalculation.
- Create curated fix catalog and trusted link validator.
- Show `How to fix`, `Risk`, `CVEs` and `Devices` tabs for each finding.
- Ensure source attribution, target versions, fallback text and warning for unsupported products.

**Done when:** all business-rule unit tests pass, no unsafe external links appear and dates are correct.

### Sprint 5 — remediation and audit
**Tasks**
- Build Open/Mitigated/Allowed status controls, with mandatory reason and compensating control for Allowed.
- Implement reopen and zero-day flag/unflag actions.
- Capture identity, email, timestamps and before/after state where approved.
- Append ActivityLog events; handle write failure and conflicts without falsely reporting success.
- Display recent activity and per-finding history.

**Done when:** each successful action updates tracker and audit log; failure leaves visible actionable state and can be reconciled.

### Sprint 6 — dashboard and reporting
**Tasks**
- Dashboard cards: total vulnerabilities and counts by Server, Endpoint and VM.
- Top exposure, overdue/P1 views, recent activity, severity filters and grouping.
- Search/sort/paginate findings and accessible details panels.
- Generate Excel workbook with sheets `Summary`, `Mitigated`, `Allowed`, `Open`, `Activity log`.
- Include engineer identities, dates, severity, team, device coverage, risk acceptance reason and export date.
- Validate exported totals against dashboard and persisted data.

**Done when:** reports match source records and can be opened in Excel; dashboard filters behave consistently.

### Sprint 7 — security, performance and UAT
**Tasks**
- Validate least-privilege permissions, tenant residency, safe error messages, URL allowlist and spreadsheet formula-injection protection on export.
- Test input sanitation, malicious filenames, CSV injection, oversized files, malformed workbooks and untrusted scanner text.
- Test multiple engineers editing simultaneously, throttling, partial imports and connector outages.
- Benchmark documented pilot fixture: 264,976 rows / 1,136 devices / 114 grouped fixes / about 13 seconds read time. Treat 13 seconds as an observed reference, not guaranteed SLA.
- Verify 60 MB upload acceptance and 20,000 tracked-row read ceiling.
- Accessibility and keyboard navigation checks.
- Obtain signoff from scan owner, remediation engineers, team leads and data-site owner.

**Done when:** critical defects closed, UAT accepted and operations/runbook completed.

### Sprint 8 — deployment and handover
**Tasks**
- Deploy to approved Power Platform environment.
- Share app and SharePoint site independently with authorized users.
- Test first-open consent for Excel Online (Business) and Office 365 Users.
- Confirm real colleagues can load the dashboard and their actions appear under correct identities.
- Publish admin onboarding, monthly scan, restore/recovery, incident response and support documentation.
- Capture deployment/version and rollback procedure.

**Done when:** production smoke test passes and operations owner accepts handover.

## 7. Phase 2 — automation (do not start without approval)

### 2.1 Approval gates
- DLP exception for ServiceNow connector scoped to CyberGuard.
- Confirm Power Apps premium licences and allowed Copilot Studio/Power Automate workflow.
- Decide ticket ownership, mapping, deduplication, close/reopen policy and credential handling.

### 2.2 Tasks
- Introduce `TicketingService` abstraction with feature flag.
- Create/update ServiceNow ticket per tracked item; prioritize zero-days as high urgency.
- Persist `TicketNumber`; avoid duplicate tickets on reimport/retry.
- Sync ticket closure and remediation state with explicit conflict rules.
- Schedule reminders for open/overdue items; stop after closure.
- Define monthly scheduled trigger, scan availability, retries and alerting; a scheduled workflow alone cannot produce scanner data unless a source is integrated.
- Add integration tests in non-production tenant, rate-limit handling, monitoring and failure alerts.

**Done when:** one finding maps to one correct ticket, reminders stop on closure and monthly workflow operates reliably with an approved data source.

## 8. Phase 3 — enterprise platform (do not start without approval)

### 3.1 Microsoft Defender feed
- Obtain approved DLP exception and read-only permissions (`Vulnerability.Read.All`, `Machine.Read.All`, `Software.Read.All` as described in source; verify exact current API scopes).
- Build connector with pagination, incremental fetch, rate-limit handling and normalized mapping.
- Reconcile Defender and file-based data without duplicate or conflicting findings.

### 3.2 Dataverse migration
- Define equivalent tables, relationships, indexes, access controls and migration scripts.
- Dry-run migration with counts, hashes and audit validation; perform rollback rehearsal.
- Switch repository adapter only after acceptance tests; avoid dual-write without explicit design.

### 3.3 Power BI
- Leadership metrics: open/overdue, by severity/team, remediation trends, zero-days, accepted risks and aging.
- Implement row-level permissions where needed; validate metrics against source records.

### 3.4 Client support
- Require signed authorization, defined scan scope and retention/deletion policy.
- Keep each client's data in a separate restricted site or approved isolated tenant architecture.
- Support client-provided export first; enable read-only Defender only after admin approval; credentialed scans remain out of scope until explicitly contracted.

## 9. Acceptance test matrix

| ID | Scenario | Expected outcome |
|---|---|---|
| AT-01 | Upload valid 12 MB / 264,976-row sample | Import preview generated; sample reference grouping ~114 fixes when mappings match |
| AT-02 | Upload >60 MB | Rejected with clear message |
| AT-03 | Upload malformed CSV/XLSX | Validation errors, no silent partial commit |
| AT-04 | Windows 11 workstation | Endpoint routing |
| AT-05 | Ubuntu server | Server routing |
| AT-06 | AVD/RDS prefix | Virtual Machine routing |
| AT-07 | Unknown OS/hostname | Unassigned for triage |
| AT-08 | CVSS 9.1, no severity | Critical / P1 / 7-day SLA |
| AT-09 | Zero-day flagged | P1 / 2-day due date / audit event |
| AT-10 | Mark Allowed without reason/control | Validation error |
| AT-11 | Reopen mitigated item | Open; old mitigation details cleared; audited |
| AT-12 | Reimport unchanged scan | No duplicate tracker items |
| AT-13 | Reimport previously fixed finding | Reopened automatically |
| AT-14 | Scanner finding disappears | Preview; closure only per selected policy |
| AT-15 | Unsafe vendor link | Link not displayed |
| AT-16 | User has app access but no SharePoint access | Data access error, no data disclosure |
| AT-17 | Two engineers update same item | Conflict detected, no silent overwrite |
| AT-18 | Export report | Five required sheets and correct totals |
| AT-19 | Simulated connector failure during import | Failure reported; safe retry/reconciliation |
| AT-20 | Client scan without authorization | Not performed |

## 10. Open questions / decisions for product owner

1. Is this a rebuild of the existing Power Apps code app, or a separate Next.js/React product?
2. Can the team access the existing source, workbook, app configuration and sanitized scanner exports?
3. Are all supported scanner formats represented by sample files? What are exact column names and mapping precedence?
4. What exact algorithm defines grouped fix identity and device finding uniqueness?
5. Should missing findings be auto-closed or only after explicit scan-owner confirmation?
6. What is the approved method for atomicity/recovery when Excel connector writes partially succeed?
7. Who may mark risks Allowed, and does that require lead approval? (Document permits engineer action; approval is not specified.)
8. How are scan scope and date determined for comparison across months?
9. What is the approved time zone and SLA start-date policy?
10. What are retention, backup and restore requirements for workbook and activity log?
11. Is the 20,000 tracked-row ceiling acceptable for production usage?
12. What specific DLP exceptions, premium licences and tenant permissions can be granted?
13. What ticketing and reporting SLAs define Phase 2/3 acceptance?

## 11. Recommended Cursor execution prompts

**Prompt 1 — audit and scaffold**
> Read `CyberGuard_Cursor_Implementation_Plan.md` fully. Inspect the current repository and identify whether it is a Power Apps code app or a standalone React app. Do not change code yet. Produce `docs/implementation-audit.md` with the current architecture, feature gaps against Phase 1, dependencies, credentials/permissions needed, architecture decisions and a prioritized implementation checklist. Do not assume missing integrations are available.

**Prompt 2 — implement one sprint**
> Implement only Sprint [N] from `CyberGuard_Cursor_Implementation_Plan.md`, respecting the architecture decision in `docs/decisions.md`. First list intended file changes and unresolved questions. Implement production-quality typed code with unit/integration tests, run lint/typecheck/tests, and summarize what is complete, untested and blocked. Do not begin the next sprint.

**Prompt 3 — review**
> Review the completed sprint against its acceptance criteria and the source-derived business rules in the plan. Identify bugs, security/privacy risks, data-integrity failures and missing tests. Fix only confirmed defects; provide an updated checklist and reproducible verification steps.

## 12. Definition of done for full Phase 1

- All Phase 1 requirements FR-01 through FR-15 are implemented and accepted.
- Rules for routing, severity, SLAs, zero-day and status are covered by deterministic tests.
- Scanner import/reimport is auditable, recoverable and does not silently lose data.
- Access requires correct Microsoft 365 and SharePoint permissions.
- Dashboard and Excel export reconcile to stored records.
- Performance and security tests have been run with representative sanitized data.
- Deployment, onboarding, monthly operations, rollback and limitations are documented.
- Phase 2/3 features remain clearly marked **not implemented** until approved.
