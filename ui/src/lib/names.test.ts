import assert from "node:assert/strict";
import { test } from "node:test";
import { initialsOf, placesOf } from "./names.ts";

const at = (...roots: string[]) => roots.map((root) => ({ root, name: root.split(/[\\/]/).at(-1) ?? "" }));
const all = (map: ReadonlyMap<string, string>) => [...map.values()];

test("only the ones that share a name say where they are", () => {
  assert.deepEqual([...placesOf(at("/c/vivero/sitio", "/c/taller", "/c/optica/sitio"))], [["/c/vivero/sitio", "vivero"], ["/c/optica/sitio", "optica"]]);
});

test("if the folder is called the same too, it says one more", () => {
  assert.deepEqual(all(placesOf(at("/a/vivero/web/sitio", "/a/optica/web/sitio", "/a/faro/sitio"))), ["vivero/web", "optica/web", "faro"]);
  assert.deepEqual(all(placesOf(at("C:\\a\\sitio", "D:\\b\\sitio"))), ["a", "b"]);
});

test("one inside a folder that ends the other's path", () => {
  assert.deepEqual(all(placesOf(at("/web/sitio", "/a/web/sitio"))), ["web", "a/web"]);
  assert.deepEqual(all(placesOf(at("/sitio", "/a/sitio"))), ["/", "a"]);
});

test("two letters, of the first and the last word", () => {
  assert.deepEqual(all(initialsOf(at("/taller-ronda", "/faro-de-niebla", "/panaderia-la-espiga", "/recetario", "/AiOrchestra", "/x"))), ["TR", "FN", "PE", "Re", "AO", "X"]);
});

test("never the same for two", () => {
  assert.deepEqual(all(initialsOf(at("/casa-mayor", "/central-mirador", "/cine-maya"))), ["CM", "Ci", "Ca"]);
  assert.deepEqual(all(initialsOf(at("/c/vivero/sitio", "/c/optica/sitio"))), ["VS", "OS"]);
});

test("a name without letters still says something", () => {
  assert.deepEqual(all(initialsOf(at("/---", "/2026"))), ["?", "20"]);
});
