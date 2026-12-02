import { cveReferenceLinks, sanitizeReferenceUrl } from "./trusted-links";

export interface ProductGuidance {
  match: RegExp;
  product: string;
  targetVersion: string;
  steps: string[];
  downloadUrl: string;
  uncertainty?: boolean;
}

const CATALOG: ProductGuidance[] = [
  {
    match: /teamviewer/i,
    product: "TeamViewer",
    targetVersion: "Install the current TeamViewer release from the vendor catalog",
    steps: [
      "Inventory installed TeamViewer Remote versions on affected devices.",
      "Download the current installer only from teamviewer.com.",
      "Deploy the update through the standard software channel and confirm the new version.",
      "Re-scan after deployment; do not mark Scanner verified until a later import confirms absence.",
    ],
    downloadUrl: "https://www.teamviewer.com/en/download/",
  },
  {
    match: /firefox/i,
    product: "Mozilla Firefox",
    targetVersion: "Current Firefox ESR or Rapid-release from Mozilla",
    steps: [
      "Identify whether devices use Firefox ESR or Rapid release.",
      "Apply the latest security update from mozilla.org (for example the MFSA referenced in the scan title).",
      "Remove obsolete Firefox installs that the vendor no longer patches.",
      "Verify the version on a sample of devices before closing the item.",
    ],
    downloadUrl: "https://www.mozilla.org/en-US/firefox/enterprise/",
  },
  {
    match: /zscaler/i,
    product: "Zscaler Client Connector",
    targetVersion: "Current Zscaler Client Connector from the vendor portal",
    steps: [
      "Confirm the installed Client Connector version.",
      "Follow Zscaler's published upgrade path for the connector.",
      "Roll out through the Zscaler admin portal or software deployment tool.",
      "Validate policy connectivity after upgrade.",
    ],
    downloadUrl: "https://www.zscaler.com/",
  },
  {
    match: /node\.?js/i,
    product: "Node.js",
    targetVersion: "Current supported LTS from nodejs.org",
    steps: [
      "List Node.js runtimes (including bundled copies in developer tools).",
      "Upgrade to a supported LTS line published on nodejs.org.",
      "Rebuild or reinstall dependent applications as required by the Node release.",
      "Retire Node.js 16 and other end-of-life lines.",
    ],
    downloadUrl: "https://nodejs.org/en/download",
  },
  {
    match: /chrome|chromium/i,
    product: "Google Chrome",
    targetVersion: "Current Chrome Enterprise stable channel",
    steps: [
      "Confirm Chrome is managed by enterprise policy.",
      "Allow or force the latest stable channel update from Chrome Enterprise.",
      "Restart browsers to complete the update.",
    ],
    downloadUrl: "https://chromeenterprise.google/",
  },
  {
    match: /visual studio code|vscode/i,
    product: "Visual Studio Code",
    targetVersion: "Current VS Code stable from Microsoft",
    steps: [
      "Update Visual Studio Code via the in-product updater or a managed package.",
      "Confirm extensions still load on the new build.",
    ],
    downloadUrl: "https://code.visualstudio.com/download",
  },
  {
    match: /visual studio/i,
    product: "Microsoft Visual Studio",
    targetVersion: "Latest Visual Studio 2022 servicing update from Microsoft",
    steps: [
      "Open Visual Studio Installer and apply the latest 17.x servicing update.",
      "Alternatively deploy the update from catalog.update.microsoft.com / Microsoft Update.",
      "Rebuild solutions if the installer requires it.",
    ],
    downloadUrl: "https://visualstudio.microsoft.com/downloads/",
  },
  {
    match: /\.net|dotnet/i,
    product: "Microsoft .NET",
    targetVersion: "Latest patched release on the installed .NET major line",
    steps: [
      "Identify installed runtimes and SDKs with `dotnet --info` on a sample host.",
      "Apply the latest Microsoft security update for that line.",
      "Restart applications that load the runtime.",
    ],
    downloadUrl: "https://msrc.microsoft.com/update-guide",
  },
];

export function lookupGuidance(product: string, title: string): ProductGuidance | null {
  const hay = `${product} ${title}`;
  return CATALOG.find((item) => item.match.test(hay)) ?? null;
}

export function buildFixGuidance(input: {
  product: string;
  title: string;
  scannerSolution: string;
  cves: string[];
}): { steps: string; referenceLink: string; uncertainty: boolean } {
  const hit = lookupGuidance(input.product, input.title);
  const cveLinks = cveReferenceLinks(input.cves, input.product);
  if (hit) {
    const download = sanitizeReferenceUrl(hit.downloadUrl);
    const primary = download ?? cveLinks[0] ?? "";
    return {
      steps: [
        `Target: ${hit.targetVersion}.`,
        ...hit.steps,
        input.scannerSolution ? `Scanner solution text: ${input.scannerSolution}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      referenceLink: primary,
      uncertainty: false,
    };
  }

  const nvd = cveLinks[0] ?? "";
  const fallbackSteps = [
    "This product is not in the curated catalog. Guidance below is the scanner solution plus trusted NVD/CVE links only.",
    "Do not assume a target version; confirm the vendor advisory before deploying a change.",
    input.scannerSolution || "No scanner solution text was provided.",
  ].join("\n");
  return { steps: fallbackSteps, referenceLink: nvd, uncertainty: true };
}
