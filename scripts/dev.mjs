import { spawn } from "node:child_process";

const api = spawn("npx", ["tsx", "server/local.ts"], { stdio: "inherit", env: process.env });
const vite = spawn("npx", ["vite"], { stdio: "inherit", env: process.env });

function shutdown() {
  api.kill("SIGTERM");
  vite.kill("SIGTERM");
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
vite.on("exit", (code) => {
  api.kill("SIGTERM");
  process.exit(code ?? 0);
});
