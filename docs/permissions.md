# Permissions

Two independent grants are required in production:

1. **App access** — share the Power Apps code app with the engineer.
2. **Data access** — Edit membership on the CyberGuard SharePoint site that holds `CyberGuard_Data.xlsx`.

Sharing the app alone must not disclose tracker rows. The UI shows a data-access error when the workbook cannot be opened.

## Connectors (Track A)

- Excel Online (Business) — user-consented, DLP-permitted
- Office 365 Users — signed-in name, email, job title

Do not assume Microsoft Graph application permissions.

## Environment (from source document; not verified in this workspace)

- Live app (existing): `https://play.managedapps.cloud.microsoft/apps/aa4e14d0-ee6b-4a49-a9a1-3cc984bf9553`
- Environment ID: `2c2e3cb9-5d15-e49d-b259-57837ca6ccd3`
- Data site: `https://persistentsystems.sharepoint.com/sites/cyberguard-29949c`

This rebuild cannot use those resources until the application owner grants access and `pac`/code-apps is enabled.

## Local development

No tenant credentials. Findings are stored per company in the browser. Sign-in uses the local user directory with roles:

| Role | Access |
|---|---|
| Admin | All companies (switcher), users, companies, import, remediation, export, platform flags |
| Company admin | That company’s users, import, remediation, export, reset that company’s workbook |
| Company employee | That company’s dashboard/findings/activity, remediation and export. No import or user admin |

Sessions expire after 8 hours. Five failed passwords lock the email for 60 seconds. This is not a replacement for Microsoft Entra ID in production.
