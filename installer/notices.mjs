// Prints the license notices of every library that ships inside the programs: Rust crates and npm packages.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : 1);

function crates() {
  const target = /host: (.+)/.exec(execFileSync("rustc", ["-vV"], { encoding: "utf8" }))[1];
  const args = ["metadata", "--locked", "--format-version", "1", "--filter-platform", target, "--features", "desktop/custom-protocol"];
  const data = JSON.parse(execFileSync("cargo", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }));
  const nodes = new Map(data.resolve.nodes.map((n) => [n.id, n]));
  // Tests and build scripts do not ship, so only normal dependencies are followed.
  const seen = new Set();
  const pending = [...data.workspace_members];
  while (pending.length) {
    const id = pending.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) pending.push(d.pkg);
  }
  return data.packages.filter((p) => p.source && seen.has(p.id)).map((p) => ({
    name: p.name, version: p.version, license: p.license, authors: p.authors, folder: dirname(p.manifest_path),
    url: p.repository ?? `https://crates.io/crates/${p.name}`,
  }));
}

function packages() {
  const lock = JSON.parse(readFileSync(join(root, "ui/package-lock.json"), "utf8"));
  // Tailwind is a development dependency, but its base styles end up in the page.
  const ships = ([path, p]) => path && ((!p.dev && !p.devOptional) || path === "node_modules/tailwindcss");
  return Object.entries(lock.packages).filter(ships).map(([path]) => join(root, "ui", path)).filter((f) => existsSync(f)).map((folder) => {
    const p = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
    const author = typeof p.author === "string" ? p.author : p.author?.name;
    return { name: p.name, version: p.version, license: p.license, authors: author ? [author] : [], folder, url: `https://www.npmjs.com/package/${p.name}` };
  });
}

function texts(p) {
  const files = readdirSync(p.folder).filter((f) => /^(licen[sc]e|copying|notice|unlicense|copyright)/i.test(f) && statSync(join(p.folder, f)).isFile());
  if (files.length) return files.sort().map((f) => readFileSync(join(p.folder, f), "utf8").replace(/\r\n/g, "\n").trim());
  // Some packages only declare their license. The standard text goes in, next to who wrote it.
  const known = ["MIT", "BSD-3-Clause", "MPL-2.0"].find((l) => p.license?.includes(l));
  if (!known) throw new Error(`${p.name} ${p.version}: no trae el texto de su licencia (${p.license}).`);
  return [readFileSync(join(here, "licenses", `${known}.txt`), "utf8").trim()];
}

const line = "=".repeat(80);
const all = [...crates().sort(byName), ...packages().sort(byName)];
// The same text is printed once, with everyone who uses it.
const groups = new Map();
for (const p of all) for (const t of texts(p)) groups.set(t, [...(groups.get(t) ?? []), p]);

const out = ["AI Orchestra incluye estas bibliotecas de otras personas. Cada una conserva su licencia.", "El código de cada una está en la dirección que la acompaña.", ""];
for (const [text, users] of groups) {
  out.push(line);
  for (const p of new Map(users.map((u) => [`${u.name} ${u.version}`, u])).values()) {
    out.push(`${p.name} ${p.version} (${p.license})${p.authors.length ? `, de ${p.authors.join(", ")}` : ""}`, `  ${p.url}`);
  }
  out.push(line, "", text, "");
}
process.stdout.write(out.join("\n"));
process.stderr.write(`Licencias: ${all.length} bibliotecas, ${groups.size} textos distintos.\n`);
