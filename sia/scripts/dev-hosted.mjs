// Runs the dev server against the hosted oazi-sia project (from .env.local)
// on port 3001, so it can sit beside the local-stack server on 3000.
// Values set here win over .env.development.local.
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
if (!env.SUPABASE_SECRET_KEY) {
  console.error("Add SUPABASE_SECRET_KEY to .env.local first.");
  process.exit(1);
}

const nextBin = new URL("../node_modules/next/dist/bin/next", import.meta.url);
const child = spawn(process.execPath, [nextBin.pathname.replace(/^\/([A-Za-z]:)/, "$1"), "dev", "-p", "3001"], {
  stdio: "inherit",
  env: { ...process.env, ...env, NEXT_DIST_DIR: ".next-hosted" },
});
child.on("exit", (code) => process.exit(code ?? 0));
