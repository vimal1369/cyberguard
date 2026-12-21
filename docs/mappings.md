# Scanner column mappings

Header matching is case-insensitive and ignores punctuation/spacing.

## Rapid7 InsightVM-style

| Domain field | Header aliases |
|---|---|
| Hostname | Asset Name, Host, Hostname, Asset |
| IPAddress | IP Address, IP |
| OperatingSystem | OS Name, Operating System, OS |
| FindingID | Vulnerability ID, Plugin ID, Finding ID |
| Title | Vulnerability Title, Title, Name |
| Product | Product, Application, Software |
| Severity | Severity, Risk |
| CVSS | CVSS Score, CVSS, CVSS v3 |
| ExploitAvailable | Exploit, Exploits, Exploit Available |
| CVEList | CVE IDs, CVE, CVEs |
| Solution | Solution, Remediation |
| ReferenceLink | Reference, See Also, References |
| ReportedDate | First Found, First Seen, Published |
| LastSeen | Last Found, Last Seen, Last Scan |

## Nessus / Tenable

| Domain field | Header aliases |
|---|---|
| Hostname | Host, DNS Name, Hostname |
| IPAddress | IP Address, IPv4 Address |
| OperatingSystem | Operating System, OS |
| FindingID | Plugin ID, Plugin, plugin.id |
| Title | Name, Plugin Name, Synopsis |
| Severity | Risk, Severity |
| CVSS | CVSS v3.0 Base Score, CVSS, CVSS Base Score |
| CVEList | CVE, CVEs |
| Solution | Solution |
| ReferenceLink | See Also |

## CrowdStrike-style

| Domain field | Header aliases |
|---|---|
| Hostname | Hostname, Host, Device |
| OperatingSystem | OS, Platform |
| FindingID | Vulnerability ID, ID |
| Title | Vulnerability Name, Title |
| Severity | Severity |
| CVSS | CVSS Score |
| ExploitAvailable | Exploit Status, Exploit |
| CVEList | CVE ID, CVE |
| Solution | Remediation, Recommendation |

## Unified / generic

Looks for Hostname, Finding ID, Title, Severity, CVSS, CVE, Product, OS. The import UI allows manual mapping when detection is generic or uncertain.
