# Security

- CyberGuard does not scan networks or run exploits.
- Scanner files are parsed in the browser worker and are not uploaded to third-party services.
- Vendor API credentials stay on the integration server or in Azure Key Vault. The browser never receives those secrets.
- Scanner sync and ticket creation require a signed-in user. Scan owners sync findings; engineers create tickets.
- Ticket payloads include only the remediation details needed by the chosen provider.
- Reference links are shown only for allowlisted hostnames, HTTPS, and subdomain-boundary matches.
- Excel export prefixes formula-like values (`=`, `+`, `-`, `@`) with a quote to reduce CSV/spreadsheet injection.
- Filenames are displayed as text; they are not executed.
- Error messages do not dump workbook contents to unauthorized users.
- Phase 2/3 connectors stay behind flags so they cannot be invoked accidentally.

## Trusted domains

nvd.nist.gov, cve.org, cisa.gov, first.org, msrc.microsoft.com, catalog.update.microsoft.com, microsoft.com, visualstudio.com, mozilla.org, firefox.com, chromeenterprise.google, chromereleases.googleblog.com, google.com, teamviewer.com, zscaler.com, nodejs.org, postgresql.org, oracle.com, azul.com, apache.org.
