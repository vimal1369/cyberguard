import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));

await build({
  absWorkingDir: path.join(root, ".."),
  entryPoints: ["src/workers/parseWorker.ts"],
  bundle: true,
  format: "esm",
  platform: "browser",
  outfile: "public/parseWorker.js",
  alias: {
    "@": path.join(root, "../src"),
  },
});
