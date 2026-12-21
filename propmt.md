Build an app named CyberGuard: a vulnerability scan, management and mitigation workspace for IT infrastructure teams.

Before you build, replace the one value in angle brackets:
 - SharePoint site: <https://yourtenant.sharepoint.com/sites/CyberGuard>

Build exactly what this specification describes. Keep every visible label word for word. If something can't be built exactly, use the closest match and tell me what's different. If you build in stages, list what's still missing after each stage.

1. PURPOSE AND USERS
 CyberGuard turns monthly vulnerability-scanner exports into owned, prioritised and auditable remediation work.
 - Engineers in the Server, Endpoint and Virtual Machine teams fix vulnerabilities, mark them Mitigated, or accept the risk (Allowed) with a reason.
 - Team leads track open and overdue items and export the report.
 - The scan owner imports the monthly scanner export.
 Everyone signs in with their Microsoft 365 work account. No extra passwords.

2. DATA
 Store all data in an Excel workbook named CyberGuard_Data.xlsx in the Documents library of the SharePoint site above. Use the Excel Online (Business) connector for data and the Office 365 Users connector (My profile) for the signed-in engineer. Each user reads and writes through their own connection, so access follows SharePoint site permissions. If the workbook doesn't exist, create it with the tables below. Don't use sample data.
 Put the site URL, the library's drive id, the workbook's item id and the two table names in one file, src/config/cyberguard.config.ts, and read the data location only from there. Also accept the site id as a fallback if the site URL is refused.

Sheet "Tracker", table VulnTracker (37 text columns, in this order):
 FindingKey, ScanMonth, Hostname, IPAddress, OperatingSystem, DeviceType, AssignedTeam, FindingID, Title, Product, Severity, CVSS, ExploitAvailable, ZeroDay, Priority, Sources, ReportedDate, LastSeen, DueDate, Status, MitigatedDate, MitigatedBy, AllowedDate, AllowedBy, AllowedReason, TicketNumber, MitigationSteps, ReferenceLink, DataNote, AffectedAssets, CVEList, RiskTypes, MitigatedAt, MitigatedByEmail, AllowedAt, AllowedByEmail, UpdatedOn
 Column notes:
 - FindingKey is the unique, URL-safe key. Device items use HOSTNAME__FINDINGID (slashes removed). Grouped fix items use FIX-<8-hex hash>-<team code>, with team codes SRV, END, VM and TRI.
 - For a grouped item, Hostname = "N devices", IPAddress = a comma-separated device list, AffectedAssets = the device count, and CVEList = the comma-separated CVEs.
 - Severity is Critical, High, Medium or Low. Priority is stored as High, Medium or Low and displayed as P1 · High, P2 · Medium, P3 · Low.
 - Status is Open, Mitigated or Allowed. ZeroDay is Yes or No.
 - RiskTypes is encoded as id:count;id:count, for example rce:412;eop:20.
 - Dates are stored as YYYY-MM-DD. MitigatedAt and AllowedAt are local timestamps with the UTC offset, for example 2026-11-05T14:32:10+05:30.
 - Cells hold at most 30,000 characters. Truncate long lists with "… +N more".

Sheet "Activity Log", table ActivityLog (10 columns):
 Timestamp, Engineer, EngineerEmail, Action, FindingKey, Title, Team, Severity, Devices, Details
 Action is one of: Imported scan, Marked mitigated, Allowed, Reopened, Flagged zero-day, Zero-day flag removed.

Sheet "Rules": a two-column reference (Rule, Definition) describing the routing, priority, SLA, zero-day and status rules in section 7.

Read rows in pages of 500 using $top/$skip. A full read (import matching, export) may take up to 40 pages. Skip blank rows, but count them when advancing the page.

3. LOOK AND FEEL
 - Light, modern dashboard with a dark top bar (zinc-950). In the bar, show a rose shield logo with a white check mark and the wordmark "CyberGuard", with "Guard" in rose (rose-400).
 - Primary colour: deep rose/crimson (oklch 0.42 0.17 25). Use 8 px corner radius and a page width of up to 1500 px.
 - Severity colours: Critical red-700, High orange-500, Medium amber-400, Low zinc-400, Unrated zinc-300.
 - Priority pills: P1 red, P2 amber, P3 grey. Status pills: Open blue, Mitigated green, Allowed amber.
 - Show dates as "05 Nov 2026" and timestamps as "05 Nov 2026, 14:32" (en-GB), and use tabular numbers.
 - Make it fully keyboard accessible, with visible focus rings, aria labels, skip link "Skip to vulnerabilities", and forced-colours support.
 - Responsive: team cards are 1/2/4 columns, and the main area is two columns on large screens.

4. MAIN SCREEN: "Vulnerability report"
 Heading row:
 - Title "Vulnerability report".
 - Subtitle: "{open} open · {overdue} overdue · {devices} devices exposed · {n} zero-day". The overdue and zero-day parts are red when above 0.

Toolbar, in this exact order:
 1. Import scan: icon of an arrow entering a square from the left.
 2. Refresh: spinning icon while it loads.
 3. Export report: icon of a box with an arrow leaving to the right. It shows "Preparing report…" while working.
 4. Row paging (shown only when there are more than 500 rows): ← "Rows 1–500" →.

Team cards (toggle filter; one active at a time):
 - Cards: "Total Vulnerabilities", Server, Endpoint, Virtual Machine. Show Unassigned only when it has rows.
 - Each card shows:
 - an icon;
 - a red "N overdue" pill;
 - a big open count, then "open · N devices";
 - a stacked severity bar;
 - "x critical · y high · z medium · w low", plus "· n unrated" when there are any.
 - The active card has a rose border and ring.

Left column:
 - "Top exposure": the 10 open items with the most affected devices for the selected team. Ties are ordered by priority. Each row shows:
 - rank, title and device count;
 - a proportional rose bar;
 - the priority pill;
 - an "Overdue" pill when applicable;
 - a version chip, "installed → target", with the target in green.
 Empty state: "No open vulnerabilities".
 - "Recent activity": the last 12 log entries, newest first. Each entry shows an engineer badge (initials circle, name, email), then "Action · Title" (or the details), and the time. If the log can't be read, show "The activity log couldn't be loaded."; when empty, show "No activity yet."

Right column: "Vulnerabilities"
 - Search box: placeholder "Product, CVE, host, IP…". It matches title, product, finding id, CVEs, host and IP.
 - Status chips with counts: Open (default), Overdue, Zero-day (open only), Mitigated, Allowed, All. When a team filter is active, add a removable team chip.
 - Severity chips with counts: All, Critical, High, Medium, Low (plus Unrated if present).
 - The list is grouped by severity, with a header bar: a coloured severity chip and "N vulnerabilities".
 - Within a group, order by: open zero-days first, then overdue, then priority, then most devices.
 - Each row has a left stripe coloured by priority, and shows:
 - title and a "Zero-day" pill;
 - priority pill, "N devices" (or the hostname in monospace), "· Team", and the version chip;
 - "Mitigated by {name} · {time}" in green, or "Allowed by {name} · {time}" in amber;
 - on the right, the status pill and the due pill.
 - Due pill (open items only): "N days overdue" red, "Due today" amber, "Due in N days" amber (≤7 days), otherwise "Due 05 Nov 2026" green.
 - Show 40 rows, then a "Show more" button and "x of y".
 - Empty state: "No vulnerabilities match".
 - Clicking a row opens the detail panel.

Errors:
 - When the data can't be loaded, show a friendly card titled "Couldn't load data from CyberGuard data" with a Retry button. Never show raw connector errors.

5. VULNERABILITY DETAIL PANEL (right-side sheet, about 672 px wide)
 Header (muted background):
 - Vendor · product, then the title. Below it: finding id (monospace) · team · "N devices" or the hostname.
 - Pills: status, priority, "Severity · CVSS x", Zero-day, due pill.
 - When Mitigated: a green banner with "Mitigated", the engineer badge (name and email) and the timestamp.
 - When Allowed: an amber banner with "Allowed", the engineer badge, the timestamp and the reason.

Fix summary card:
 - "Running" {product installed version} → "Update to" {target version, or KB list, or "See vendor guidance"}.
 - Primary button, in order of preference: "Download update", "Get update from catalog" (KB), "Open fix guide" or "Open update page". It opens a new tab, with a small shield icon and the source name, such as "Mozilla".
 - If there is no public download, show "No public download — follow the vendor guidance". For Zscaler, show "Deploy the update from your Zscaler admin portal".

Tabs:
 1. How to fix: the lead sentence and numbered steps. Then a "Trusted sources" list, where each link shows an icon (download, advisory or guide), a label and the source. Then: "N links in the scan data pointed to an unverified site and are not shown."
 2. Risk:
 - A red card, "Main risk: {risk type}", with its impact text.
 - Four stat tiles: Devices exposed, Severity (CVSS), Exploit available, Overdue (N days or No).
 - "What an attacker could do": each risk type with its impact, and a count when there are several CVEs.
 - "Why this product matters" context.
 - The note: "Risk types come from the scanner's vulnerability titles. Check active exploitation for each CVE in CISA KEV on the CVEs tab."
 3. CVEs (count): each CVE with links to NVD, CVE.org and CISA KEV, plus MSRC for Microsoft products.
 4. Devices (count): the device list in 2–3 monospace columns. If it's truncated: "N more devices are not listed here; the export report includes the full list."
 5. Details:
 - Operating system; Device type · team; IP address (single device only); Reported; Due; Last seen by scanner; Scan month; Scanner.
 - ServiceNow ticket, only when set. Mitigated or Allowed time and name.
 - Notes, in an amber callout.

Update status section:
 - When Open:
 - The signed-in engineer card, with "Recorded as engineer". If the profile can't load, show an "Engineer" name field instead: "Your name", required.
 - Buttons: Mark mitigated, and Flag as zero-day / Remove zero-day flag.
 - The zero-day button asks for confirmation. Flagging: "Priority becomes P1 · High and the due date moves to 2 days from today." Removing: "Priority and due date return to the severity-based SLA."
 - Box "Allow (accept risk)": a textarea with placeholder "Business reason and compensating control", and a button "Allow this vulnerability" that is disabled until a reason is entered.
 - When Mitigated or Allowed: a Reopen button. Confirm with "It goes back to Open and its mitigated or allowed details are cleared."
 - Show "Saving…" while a change is saved.
 - Every action writes the row, then appends an ActivityLog entry. If the log write fails, warn "Saved, but the activity log entry could not be written."
 - Before writing, re-read the row. If someone else changed it, don't overwrite. Say "Someone else updated this vulnerability. The latest data is loaded."

6. IMPORT SCAN (right-side sheet, "Import scan file")
 - Subtitle: "Nessus, Tenable VM, CrowdStrike Spotlight or a sheet with host and vulnerability columns".
 - Drop zone: "Drop the scan file here or choose a file". Accepts .xlsx, .xls and .csv, up to 60 MB.
 - Errors: "Choose an Excel (.xlsx, .xls) or CSV file." / "The file is larger than 60 MB."
 - Read the whole file in the browser. Stream large .xlsx files row by row so a 265,000-row, 12 MB file reads in seconds without running out of memory. Show "N rows read" while reading. The file is never sent anywhere else.
 - Read every sheet and detect its format from the headers:
 - Tenable VM: asset.hostname + plugin.id.
 - CrowdStrike Spotlight: host_info.hostname + cve.id.
 - Nessus: Plugin ID + Risk.
 - Vulnerability report (Rapid7 InsightVM style): Vulnerability Title + Asset IP Address or Asset Names.
 - Generic: any sheet with a host or IP column and a finding/CVE/title column.
 - Match headers case-insensitively, using these aliases:
 - host: NetBIOS Name, asset.hostname, host_info.hostname, Asset Names, Asset Name, Hostname, Host Name, DNS Name, Computer Name, Device Name, Host
 - ip: asset.ipv4, host_info.local_ip, Asset IP Address, IP Address, IPv4, IP
 - os: Operating System, asset.operating_system, host_info.os_version, Asset OS Name, Asset OS, OS, Platform
 - finding id: CVE, finding.cve, cve.id, Finding ID, CVE ID, Vulnerability ID, QID, Plugin ID
 - title: Vulnerability Title, Name, plugin.name, Title, Plugin Name, Vulnerability
 - severity: Risk, finding.severity, cve.severity, Severity
 - cvss: CVSS v3.0 Base Score, plugin.cvss3_base_score, cve.base_score, CVSS
 - status: finding.state, Status, State
 - first seen: First Discovered, finding.first_found, First Seen
 - last seen: Last Observed, finding.last_found, Last Seen, Last Scan
 - fixed: finding.last_fixed, Last Fixed, Fixed Date
 - exploit: Exploit Available, plugin.exploit_available, exploit_status
 - fix ids: remediation_kb, remediation.ids, KB, Patch ID
 - solution: Solution, remediation.action, Remediation, Recommendation
 - references: See Also, References, Link
 - product: Product, product.name
 - evidence: Path, Proof, Plugin Output
 - age: Days Range, Age, Ageing
 - Data clean-up:
 - Severity words map to Critical, High, Medium and Low; Info and None map to Low. A numeric severity uses CVSS bands (≥9 Critical, ≥7 High, ≥4 Medium, else Low).
 - A sheet named after a severity (for example "Critical Vul") sets the severity of its rows.
 - If the hostname is missing, use the IP and note "Hostname missing in scan - IP used as hostname".
 - Ignore MAC-address hostnames.
 - Read the installed product and version from the evidence text, for example "Vulnerable software installed: Mozilla Firefox 158.0.0.3".
 - Tracking modes, offered as a choice under "Track as":
 - "One row per device and vulnerability": allowed up to 5,000 device findings.
 - "One row per fix and team" (default for large files): group rows that share the same solution text (or the same title family, without CVE ids) and team. Keep the device list, CVE list, the highest severity and CVSS, product, OS and risk-type counts on each row. Title the row "{common prefix} (N vulnerabilities)" when it covers several.
 - When there are more than 5,000 device findings, show "Too many rows to track one by one".
 - Scan month field (YYYY-MM), defaulting to the latest scan date. Error: "Use the format YYYY-MM."
 - Option to close items that are no longer reported (off by default).
 - Review summary tiles: New vulnerabilities, Reopened, Scanner verified, Seen again, Unchanged, New zero-days. Then "New and reopened by team: Server n · Endpoint n …", and a preview list of changes tagged "New", "New · zero-day" or "Reopened".
 - Merge rules against existing rows (matched by FindingKey):
 - New key: add the row.
 - Mitigated but still detected in a newer scan: reopen it. Clear the mitigation fields and add the note "Reopened: still detected in {month} scan".
 - Open, but the scanner reports it fixed: mark it Mitigated by "Scanner verified".
 - Seen again with a newer last-seen date or changed device counts: update LastSeen, ScanMonth and the counts.
 - Close missing (if chosen): open items of the same mode and team that are absent from the file become Mitigated by "Scanner verified", with the note "Not detected in {month} scan".
 - Button "Apply N changes" (or "Nothing to change"), and "Choose another file".
 - Show a progress bar and a "Stop after current row" button.
 - Result: "N added · N updated · N skipped (changed by someone else)", with "Done" and "Import another file".
 - After the import, append an ActivityLog entry, Action "Imported scan", with Details "{file}: N added, N updated". Show a toast "Import finished: N added, N updated".

7. BUSINESS RULES
 Team routing, applied in order:
 1. Hostname prefix AVD- or RDS- → device type Virtual Machine, team Virtual Machine.
 2. OS contains Server, Linux, Ubuntu, Red Hat, RHEL, CentOS, Debian or SUSE → Server.
 3. Windows 10, Windows 11 or macOS → device type Workstation, team Endpoint.
 4. Anything else → device type Unknown, team Unassigned. Add the note "OS not recognised - assign a team manually".
 Hostname/OS conflicts are noted for follow-up: a DB- or APP- hostname on a client OS, or a WS- hostname on Windows Server.
 Priority: P1 · High for a zero-day, Critical or High severity; P2 · Medium for Medium; P3 · Low for Low.
 SLA due date: reported date + 7 days (Critical), 30 (High), 90 (Medium) or 180 (Low). A zero-day is due today + 2 days.
 Zero-day: detected automatically when the item has a CVE, a public exploit is available, and the scanner lists no vendor fix. Engineers can flag or unflag it by hand. Unflagging restores the severity SLA from the reported date.
 Overdue: status is Open and the due date is before today.

8. FIX GUIDANCE FROM TRUSTED SOURCES ONLY
 Show a link only if its domain is on this allowlist; always use https. Hide all other links and count them.
 Trusted domains: nvd.nist.gov, cve.org, cisa.gov, first.org, msrc.microsoft.com, catalog.update.microsoft.com, microsoft.com, visualstudio.com, mozilla.org, firefox.com, chromeenterprise.google, chromereleases.googleblog.com, google.com, teamviewer.com, zscaler.com, nodejs.org, postgresql.org, oracle.com, azul.com, apache.org.
 Product catalog (match on the product, then the title), with official download and advisory pages:
 - Mozilla Firefox: firefox.com/en-US/download/all/ | mozilla.org/en-US/security/advisories/
 - Microsoft Edge: microsoft.com/en-us/edge/business/download | Edge security release notes on learn.microsoft.com
 - Google Chrome: chromeenterprise.google/download/ | chromereleases.googleblog.com
 - TeamViewer: teamviewer.com/en/download/windows/ | TeamViewer security bulletins
 - Zscaler Client Connector: no public download (deploy from the admin portal)
 - Visual Studio Code: code.visualstudio.com/download | code.visualstudio.com/updates
 - Visual Studio: visualstudio.microsoft.com/downloads/ | Visual Studio release notes
 - Microsoft 365 Apps: update history by date | Microsoft 365 Apps security updates
 - .NET and .NET Framework: dotnet.microsoft.com downloads | msrc.microsoft.com/update-guide
 - Node.js: nodejs.org/en/download | nodejs.org/en/blog/vulnerability
 - PostgreSQL: postgresql.org/download/ | postgresql.org/support/security/
 - Azul Zulu: azul.com/downloads/
 - Oracle Java: oracle.com/java/technologies/downloads/ | oracle.com/security-alerts/
 - Apache Log4j: logging.apache.org download | logging.apache.org security
 - Microsoft Defender: microsoft.com/en-us/wdsi/defenderupdates | msrc.microsoft.com/update-guide
 - Microsoft Windows: catalog.update.microsoft.com | msrc.microsoft.com/update-guide
 - Versions: read "installed" from the product string (for example "Mozilla Firefox 158.0.0.3"). Read the target from the solution text ("upgrade to … version X", "version X or later", "and < X", "fixed in Firefox 159"), or use "Latest version".
 - KB numbers: extract them, keeping only the KBs listed for the device's own OS family (for example Windows 11). Link each KB to the Microsoft Update Catalog search.
 - Mozilla advisories: link MFSA ids, for example MFSA2026-118, to the Mozilla advisory page.
 - Steps: use the scanner's solution text split into numbered steps, ending with "Rescan to confirm". For Windows configuration findings, use built-in Microsoft Learn guides instead: SMBv1, LAPS, .NET, RDP, kernel/elevation, cumulative updates, Defender real-time protection, TLS 1.0/1.1, Print Spooler, ciphers, firewall, unsupported OS.
 Risk types, classified from vulnerability titles and shown with these impacts:
 - Remote code execution: An attacker could run their own code on the device, usually by luring a user to a malicious page, file or message, then install malware or ransomware or steal data.
 - Privilege escalation: A standard user or malware already on the device could gain administrator or SYSTEM rights and take full control.
 - Command or path injection: Crafted input could run system commands or read and write files outside the allowed location.
 - Access-control bypass: Security checks can be skipped, letting an attacker reach functions or data they should not, or get past sign-in and 2FA.
 - Unsupported version: The vendor no longer ships security fixes for this version, so every newly found vulnerability stays open for good.
 - Information disclosure: Memory contents, credentials, tokens or files could leak to an attacker and help a follow-on attack.
 - Improper input handling: Unexpected input is not handled safely; depending on the code path it can crash the app, expose data or allow code execution.
 - Missing security update: Vulnerabilities the vendor has already published and fixed stay exploitable on this version, and attackers actively target known, unpatched flaws.
 - Spoofing: Attackers could fake trusted content, addresses or prompts to trick users into giving up credentials or approving actions.
 - Denial of service: An attacker could crash or hang the application or service and disrupt users.
 - Insecure configuration: A hardening gap that widens the attack surface; attackers commonly abuse such settings for lateral movement or interception.
 "Why this product matters" context, by category:
 - Browsers open untrusted internet content all day, so unpatched browser flaws are one of the most common ways attackers get in.
 - Remote-access tools can hand an attacker interactive control of the device.
 - Security and network agents run with high privileges.
 - Malicious Office documents are a leading phishing payload.
 - Developer tools hold code and secrets (supply-chain risk).
 - Every app on a runtime inherits its flaws.
 - Database flaws expose business data.
 - Libraries spread one flaw widely (Log4Shell).
 - Operating-system flaws affect every application on the device.

9. EXPORT REPORT
 Export report downloads CyberGuard_Vulnerability_Report_<YYYY-MM-DD>.xlsx, built in the browser from all rows plus the full activity log. Dates are real Excel dates in "dd mmm yyyy hh:mm" format, with auto-filter and sensible column widths. Sheets:
 1. Summary:
 - "CyberGuard vulnerability report", Generated (date and time), Generated by (the signed-in engineer).
 - A table of Status (Open, Mitigated, Allowed) × Critical, High, Medium, Low, Total.
 - "Mitigations by engineer" with Items and Devices.
 2. Mitigated: Severity, Title, Team, Devices, Software, Version change, Mitigated by, Engineer email, Mitigated at, Reported, Due, Within SLA (Yes/No), Vulnerability ID, CVEs.
 3. Allowed: Severity, Title, Team, Devices, Allowed by, Engineer email, Allowed at, Reason, Vulnerability ID.
 4. Open: Severity, Priority, Title, Team, Devices, Software, Version change, Reported, Due, Days overdue, Zero-day, Vulnerability ID.
 5. Activity log: Time, Engineer, Engineer email, Action, Title, Team, Severity, Devices, Details (newest first).
 If the export fails, say "Couldn't build the report. Try again."

10. ENGINEER IDENTITY AND AUDIT
 - Read the signed-in user's display name, email (mail or userPrincipalName) and job title from Office 365 Users My profile. Record them on every action, never typed by hand, unless the profile can't load.
 - Mitigated: set Status, MitigatedDate, MitigatedAt, MitigatedBy, MitigatedByEmail and UpdatedOn.
 - Allowed: set Status, AllowedDate, AllowedAt, AllowedBy, AllowedByEmail, AllowedReason and UpdatedOn.
 - Reopen: clear all of the above and set Status back to Open.
 - Every action and import appends one ActivityLog row.

11. OUT OF SCOPE FOR THIS BUILD (Phase 2, only if our DLP policy allows)
 Don't build these now. Show them only if I ask later:
 - Create a ServiceNow incident per open item, with zero-days as high priority, and store the number in TicketNumber.
 - Remind each team until its items are mitigated, and stop when the ticket is closed.
 - Run the import and reminders automatically every month.
 - Read live data from Microsoft Defender Vulnerability Management (Vulnerability.Read.All, Machine.Read.All, Software.Read.All).

12. ACCEPTANCE CHECKS
 1. The dashboard loads from CyberGuard_Data.xlsx on my site, with no sample data.
 2. Importing a large Rapid7-style export (about 265,000 rows) completes. Fix items appear grouped by team, with device counts, CVE lists and fix links.
 3. Mark mitigated records my name, email and time on the item, in Recent activity and in the export.
 4. Allow requires a reason. Reopen clears the details. Zero-day flag changes the priority to P1 and the due date to 2 days from today.
 5. The severity chips and grouping, team cards, search and status chips all filter correctly.
 6. Export report downloads the five-sheet workbook with real Excel dates.
 7. Only trusted-domain links ever appear.
 8. A colleague with edit access to the SharePoint site can use the app. Without access, they see the friendly "Couldn't load data" message.