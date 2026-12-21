function flag(name: string, fallback = false): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw === "true" || raw === "1";
}

export const featureFlags = {
  phase2Ticketing: flag("NEXT_PUBLIC_FEATURE_PHASE2_TICKETING"),
  phase3Defender: flag("NEXT_PUBLIC_FEATURE_PHASE3_DEFENDER"),
  phase3Dataverse: flag("NEXT_PUBLIC_FEATURE_PHASE3_DATAVERSE"),
} as const;

export type FeatureFlags = typeof featureFlags;
