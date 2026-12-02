/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_NAME?: string;
  readonly VITE_POWER_PLATFORM_ENVIRONMENT_ID?: string;
  readonly VITE_SHAREPOINT_SITE_URL?: string;
  readonly VITE_WORKBOOK_NAME?: string;
  readonly VITE_FEATURE_PHASE2_TICKETING?: string;
  readonly VITE_FEATURE_PHASE3_DEFENDER?: string;
  readonly VITE_FEATURE_PHASE3_DATAVERSE?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
