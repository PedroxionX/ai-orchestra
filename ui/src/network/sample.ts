// The network of the tests. Everything in it is made up, and the public addresses are of the ranges reserved for examples.
import { readFileSync } from "node:fs";
import type { NetworkView } from "../types/NetworkView.ts";

export const sample = (): NetworkView => JSON.parse(readFileSync(new URL("./sample.json", import.meta.url), "utf8"));
/** When its machines answered. */
export const NOW = new Date(1798300800 * 1000 + 60_000);
