import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "coverage",
      ".next",
      "public/parseWorker.js",
      "src/features/admin",
      "src/features/activity",
      "src/features/findings/FindingsPage.tsx",
      "src/features/auth/AuthShell.tsx",
      "src/features/auth/JoinCompanyPage.tsx",
      "src/features/auth/SignupCompanyPage.tsx",
      "src/integrations/identity/directory.ts",
      "src/integrations/identity/session.ts",
      "src/integrations/identity/password.ts",
      "src/integrations/identity/localIdentity.ts",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
  {
    files: ["server/**/*.ts", "scripts/**/*.mjs", "next.config.ts", "postcss.config.mjs"],
    languageOptions: {
      globals: globals.node,
    },
  },
);
