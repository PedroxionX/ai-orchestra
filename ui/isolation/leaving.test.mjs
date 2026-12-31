// On a Mac there are two ways to leave, and none can lose what isn't saved: closing the window, and ⌘Q or the Dock.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { appWindow, until, wait } from "./browsers.mjs";

const desktop = fileURLToPath(new URL("../../target/release/desktop", import.meta.url));
const work = realpathSync(mkdtempSync(join(tmpdir(), "leaving-")));
after(() => rmSync(work, { recursive: true, force: true }));
const skip = process.platform !== "darwin" ? "Only on a Mac" : !existsSync(desktop) && `Build it first: ${desktop}`;

for (const how of ["close", "quit"]) {
  test(`with something half written, ${how} asks first`, { skip }, async () => {
    const root = join(work, how, "shop");
    const data = join(work, how, "data");
    mkdirSync(root, { recursive: true });
    mkdirSync(join(data, "ai-orchestra"), { recursive: true });
    writeFileSync(join(root, "AGENTS.md"), "# Guide\n");
    writeFileSync(join(data, "ai-orchestra/state.toml"), `open_projects = [${JSON.stringify(root)}]\ncurrent_project = ${JSON.stringify(root)}\n`);
    const b = await appWindow(desktop, { XDG_DATA_HOME: data });
    const button = (text) => `[...document.querySelectorAll("button, [role=radio]")].find((x) => (x.getAttribute("aria-label") ?? x.innerText).trim().startsWith(${JSON.stringify(text)}))`;
    const click = (text) => until(text, () => b.run(`const e = ${button(text)}; if (!e) return false; e.click(); return true;`));
    const asked = () => until("the question", () => b.run(`return document.querySelector("[role=dialog], [role=alertdialog]")?.innerText.includes("AGENTS.md")`));
    try {
      await click("AGENTS.md");
      await click("Lectura");
      await click("Editar");
      await until("the editor", () => b.run(`const e = document.querySelector(".cm-content"); e?.focus(); return !!e && document.execCommand("insertText", false, "HALF ");`));
      // The window hears it from the page, and nobody leaves that fast.
      await wait(500);
      await b.leave(how);
      await asked();
      await click("Seguir aquí");
      assert.ok(await b.run(`return document.querySelector(".cm-content").innerText.includes("HALF")`), "it is still there");
      await b.leave(how);
      await asked();
      await click("Cerrar sin guardar").catch((e) => assert.equal(e.message, "The window closed"));
      await b.closed;
      assert.equal(readFileSync(join(root, "AGENTS.md"), "utf8"), "# Guide\n");
    } finally {
      await b.close();
    }
  });

  test(`with nothing pending, ${how} just leaves`, { skip }, async () => {
    const b = await appWindow(desktop, { XDG_DATA_HOME: join(work, how, "empty") });
    try {
      await b.leave(how);
      await b.closed;
    } finally {
      await b.close();
    }
  });
}
