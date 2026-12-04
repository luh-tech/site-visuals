// The packages are public; the registry and the holdings' other repositories are not. This check reads every file
// npm would pack for each workspace, plus the generated types, and fails on an internal record id, a private
// repository name or a venture enum list (L4 2026-12-03: "Leave it out"; "Mark it deprecated, leave history").
// It exists because generated types carried registry descriptions into public files from bf85799 on.
//
//   node scripts/check-public-text.mjs            check the packed and generated files
//   node scripts/check-public-text.mjs FILE...    check the named files (the seeded tests use this)
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const RULES = [
  ["internal record id", /\b(?:d-20\d{2}-\d{2}-\d{2}-[a-z0-9-]+|(?:FU|ARC|DEC|RULE)-[A-Z0-9][A-Z0-9-]*[A-Z0-9])\b/g],
  ["private repository", /\b(?:business-tools|schema-registry|luhtech-vault|Ectropy-Business|LuhTech-Business|Siltana-Business|desconops-org|desconops-standard-source|ectropy-schemas-source|theme\.py|brands\.json)\b|luh-tech\/(?!site-visuals\b)[A-Za-z0-9_.-]+/g],
  ["venture enum value", /["'](?:pelto|jscone|jobsitecontrol|qullqa|raizal|replique|hilja)["']/g],
];
// The kit's own public source comments name the two deliverables that built it; they are public in this repository.
export const ALLOWED = new Set(["d-2026-10-16-bt-figure-kit", "d-2026-10-16-lb-figure-kit-architecture"]);

export function findings(file, text) {
  const out = [];
  for (const [rule, re] of RULES) {
    for (const m of text.matchAll(re)) {
      if (ALLOWED.has(m[0])) continue;
      const line = text.slice(0, m.index).split("\n").length;
      out.push(`${file}:${line}: ${rule}: ${m[0]}`);
    }
  }
  return out;
}

// npm 11 prints `npm pack --json` as an array of packs; npm 12 as an object keyed by package name. publish.yml
// installs npm@latest, CI the runner's npm: both shapes are read.
export function packEntry(parsed) {
  const pack = Array.isArray(parsed) ? parsed[0] : Object.values(parsed ?? {})[0];
  if (!pack || !Array.isArray(pack.files)) throw new Error("npm pack --json: no files listed");
  return pack;
}

function packed(root, workspace) {
  const args = ["pack", "--dry-run", "--json", ...(workspace ? ["-w", workspace] : [])];
  const pack = packEntry(JSON.parse(execFileSync("npm", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })));
  const base = workspace ? join(root, "packages", workspace.split("/")[1]) : root;
  return pack.files.map((f) => join(base, f.path));
}

function generated(dir) {
  return readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => join(dir, f));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = new URL("..", import.meta.url).pathname;
  const files = process.argv.length > 2 ? process.argv.slice(2)
    : [...packed(root), ...packed(root, "@luhtech/figures"), ...generated(join(root, "packages/figures/src/generated"))];
  const all = files.flatMap((f) => findings(f.replace(root, ""), readFileSync(f, "utf8")));
  for (const f of all) console.error(f);
  console.log(`public text: ${files.length} file(s), ${all.length} finding(s)`);
  process.exit(all.length ? 1 : 0);
}
