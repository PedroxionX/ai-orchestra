import assert from "node:assert/strict";
import { test } from "node:test";
import type { SectionChoice } from "@/types/SectionChoice";
import { moved, shows, turned } from "./order.ts";

const all: SectionChoice[] = [{ id: "project", shown: true }, { id: "notebook", shown: true }, { id: "mockups", shown: false }];
const ids = (list: SectionChoice[]) => list.map((s) => s.id).join(" ");

test("a section moves one place, and never out of the list", () => {
  assert.equal(ids(moved(all, "mockups", -1)), "project mockups notebook");
  assert.equal(ids(moved(all, "project", 1)), "notebook project mockups");
  assert.equal(ids(moved(all, "project", -1)), ids(all));
  assert.equal(ids(moved(all, "mockups", 1)), ids(all));
  assert.equal(ids(moved(all, "specs", 1)), ids(all), "one that is not there");
});

test("each one is turned on and off, except the project", () => {
  assert.equal(shows(turned(all, "mockups", true), "mockups"), true);
  assert.equal(shows(turned(all, "notebook", false), "notebook"), false);
  assert.equal(shows(turned(all, "project", false), "project"), true);
  assert.equal(shows(all, "specs"), false);
});
