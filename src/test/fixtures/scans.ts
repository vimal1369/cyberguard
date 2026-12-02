export const RAPID7_CSV = `Asset Name,IP Address,OS Name,Vulnerability ID,Vulnerability Title,Product,Severity,CVSS Score,Exploit,CVE IDs,Solution,First Found,Last Found
W11-01,10.0.0.5,Windows 11,firefox-159,Firefox 159 security update,Mozilla Firefox 158.0.0.3,High,8.1,No,CVE-2026-1111,Upgrade Firefox,2026-11-01,2026-11-04
UBUNTU-01,10.0.1.9,Ubuntu 22.04,openssh-1,OpenSSH missing security update,OpenSSH,Medium,5.0,No,,Apply vendor patches,2026-11-01,2026-11-04
AVD-01,10.0.2.9,Windows 11,edge-1,Microsoft Edge update,Microsoft Edge,Low,3.1,No,CVE-2026-2222,Update Edge,2026-11-01,2026-11-04
ODD-01,10.0.3.9,FreeBSD,x-1,Unknown device finding,Custom,High,7.2,No,,See notes,2026-11-01,2026-11-04
`;

export const NESSUS_CSV = `Host,Plugin ID,Name,Risk,CVSS v3.0 Base Score,CVE,Solution,Operating System
db-client-01,12345,Buffer overflow,Critical,9.8,CVE-2024-9999,Upgrade,Windows 11
`;

export const ZERO_DAY_CSV = `Hostname,Finding ID,Title,Severity,CVSS,Exploit Available,CVE,Solution,OS
SRV-LIN-01,zd-1,Remote code execution in example,Critical,9.9,Yes,CVE-2026-3333,No vendor fix available,Ubuntu
`;

export const MALFORMED_CSV = `not,a,valid
only,two
`;

export const GENERIC_MAPPED_CSV = `Hostname,Finding ID,Title,OS,CVSS
WS-01,p-1,Workstation issue,Windows 11,9.1
`;

export const CROWDSTRIKE_CSV = `AID,Hostname,Vulnerability Name,Exploit Status,CVSS v3,OS,CVE IDs,Solution
abc123,CS-WS-01,Example Falcon finding,Available,7.5,Windows 11,CVE-2026-4401,Apply vendor patch
`;

export const TENABLE_CSV = `DNS Name,Plugin ID,Plugin Name,Risk,CVSS v3 Base Score,CVE,Solution,Operating System
tenable-db.example,19506,SSL certificate expires soon,Medium,5.0,,Renew certificate,Ubuntu 22.04
`;
