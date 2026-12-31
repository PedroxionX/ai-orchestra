import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("..", import.meta.url));

/** What a disk that doesn't tell capitals apart gives, as the one of a Mac: `.ts` goes before `.tsx`. */
function onMac(files: string[], name: string): string | undefined {
  return [".ts", ".tsx"].map((end) => files.find((f) => f.toLowerCase() === (name + end).toLowerCase())).find(Boolean);
}

test("an import finds the same file on a Mac, where Plan and plan are the same name", () => {
  assert.equal(onMac(["Plan.tsx", "plan.ts"], "Plan"), "plan.ts");
  const wrong: string[] = [];
  for (const file of readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f))) {
    for (const [, from = ""] of readFileSync(join(SRC, file), "utf8").matchAll(/(?:from|import\()\s*"((?:\.|@\/)[^"]*)"/g)) {
      const path = from.startsWith("@/") ? join(SRC, from.slice(2)) : join(SRC, dirname(file), from);
      let files: string[];
      try {
        files = readdirSync(dirname(path));
      } catch {
        continue;
      }
      const name = basename(path);
      const found = onMac(files, name);
      if (found && !files.includes(name) && !found.startsWith(`${name}.`)) wrong.push(`${file}: "${from}" finds ${found}. Write its ending.`);
    }
  }
  assert.deepEqual(wrong, []);
});
