function flag(name: keyof ImportMetaEnv, fallback = false): boolean {
  const raw = import.meta.env?.[name];
  if (raw === undefined) return fallback;
  return raw === "true" || raw === "1";
}

export const featureFlags = {
  phase2Ticketing: flag("VITE_FEATURE_PHASE2_TICKETING"),
  phase3Defender: flag("VITE_FEATURE_PHASE3_DEFENDER"),
  phase3Dataverse: flag("VITE_FEATURE_PHASE3_DATAVERSE"),
} as const;

export type FeatureFlags = typeof featureFlags;
