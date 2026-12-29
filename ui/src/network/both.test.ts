// The two views show the same: what is known of a network is looked for in what each one draws. A new fact goes here too.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer, type ViteDevServer } from "vite";
import type { NetworkView } from "../types/NetworkView.ts";
import type { Desk, Look, Tab } from "./desk.ts";
import { sample } from "./sample.ts";

let vite: ViteDevServer;
type Any = Record<string, ComponentType<Record<string, unknown>>>;
let [parts, plan, lanes, desks]: Any[] = [];
before(async () => {
  // There is no window here: the page is only written as text.
  const anything: unknown = new Proxy(() => {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => "" : key === "then" ? undefined : anything), apply: () => anything, construct: () => anything as object, set: () => true });
  Object.assign(globalThis, { document: anything, location: new URL("http://localhost/"), window: globalThis, isTauri: true, __TAURI_INTERNALS__: {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
  vite = await createServer({ root: fileURLToPath(new URL("../..", import.meta.url)), server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error",
    // The editor of the notebook draws as soon as it is loaded. Nothing of a network uses it.
    plugins: [{ name: "no-editor", enforce: "pre", load: (id) => (id.endsWith("/notebook/drawn.ts") ? "export {};" : null) }] });
  const load = (file: string) => vite.ssrLoadModule(`/src/network/${file}`) as Promise<Any>;
  [parts, plan, lanes, desks] = [await load("parts.tsx"), await load("Plan.tsx"), await load("Lanes.tsx"), await load("desk.ts")];
});
after(() => vite.close());

const plain = (html: string) => html.replace(/<(b|small|span|dt|dd|p|li|h\d|button|div|section|code)\b[^>]*>/g, " ").replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ");

async function shown(view: NetworkView, look: Look, set: (d: Desk) => void): Promise<string> {
  const Made = desks!.Desk as unknown as new (...args: unknown[]) => Desk;
  const desk = new Made({ network: async () => view }, () => {}, true, look, "casa-jacaranda");
  await desk.reload();
  set(desk);
  const around = { desk, net: desk.net, terminals: null, scripts: { view: null, error: null, states: new Map(), reload: async () => {} }, narrow: false, onNotice() {}, onProject() {}, onPrompt() {}, running: () => null };
  const View = look === "plan" ? plan!.Plan! : lanes!.Lanes!;
  return plain(renderToStaticMarkup(createElement(parts!.NetProvider!, { value: around }, createElement(View, { width: 1440, height: 900, taken: 0, onAgent() {} }))));
}

const TABS: Tab[] = ["today", "net", "system", "run"];
/** All that a view says of a machine: at first sight and with it open. */
const ofMachine = async (view: NetworkView, look: Look, id: string) =>
  (await Promise.all([shown(view, look, (d) => { d.addressesOpen = true; }), ...TABS.map((tab) => shown(view, look, (d) => { d.sel = id; d.tab = tab; }))])).join(" ");
const ofNetwork = async (view: NetworkView, look: Look) =>
  (await Promise.all([shown(view, look, () => {}), shown(view, look, (d) => { d.netOpen = true; }), shown(view, look, (d) => { d.addressesOpen = true; })])).join(" ");

/** What is known of each machine, as a person reads it. */
function known(view: NetworkView, id: string): string[] {
  const m = view.network.machines.find((x) => x.id === id)!;
  const f = view.known.readings.find((r) => r.machine === id)?.facts;
  const { spans } = view.network;
  const name = (s: string) => view.services.find((x) => x.id === s)!.name;
  return [
    m.id, m.model, m.address, m.assigned && { fixed: "Fija", kept: "Reservada", lent: "Prestada" }[m.assigned], m.mac, m.wire && { cable: "Cable", wifi: "Wi-Fi" }[m.wire], m.user && m.address && `${m.user}@${m.address}`,
    f?.mac, f?.vpn, f?.card, f?.radio, f?.host, f?.os, f?.kernel, f?.cpu, f?.key, f?.certificate?.name, f?.ms && `${f.ms} ms`, f?.heat && `${f.heat} °C`, f?.updates && `${f.updates} actualizaci`, f?.memory && `${Math.round((100 * f.memory.used) / f.memory.total)} %`,
    ...(f?.disks ?? []).map((d) => `${Math.round((100 * d.used) / d.total)} %`), ...(f?.ports ?? []).flatMap((p) => [String(p.port), p.name, p.process]),
    ...spans.filter((s) => s.machine === id).flatMap((s) => [name(s.service), ...s.users]), ...view.depends.filter((d) => d.machine === id).map((d) => d.name), ...view.known.done.filter((d) => d.machine === id).map((d) => d.text),
  ].filter((x): x is string => typeof x === "string" && x !== "");
}

test("both views say all that is known of each machine", async () => {
  const view = sample();
  for (const { id } of view.network.machines) for (const look of ["plan", "lanes"] as const) {
    const said = await ofMachine(view, look, id);
    assert.deepEqual(known(view, id).filter((x) => !said.includes(x)), [], `${look}, ${id}`);
  }
});

test("both views say all that is known of the network", async () => {
  const view = sample();
  const { range, gateway, dns, internet, vpn, opens } = view.network.lan;
  const all = [range!, gateway!, dns!, ".100", ".199", internet!.ip!, "300", "50", vpn!.name, vpn!.range!, ...opens.flatMap((o) => [o.from, o.why]), ...view.strangers.flatMap((s) => [s.ip, s.mac!, s.host, s.maker, s.guess]).filter((x) => x !== null && x !== undefined),
    ...Object.values(view.network.why), "6 equipos en casa", "1 afuera", "1 servicio de otros", "14 nov 2026", "192.168.40.11", "Desde cuándo está gorrion", "Cómo se conecta cenzontle"];
  for (const look of ["plan", "lanes"] as const) {
    const said = await ofNetwork(view, look);
    assert.deepEqual(all.filter((x) => !said.includes(x)), [], look);
  }
});

test("in a past date, both show what was written down then, and nothing that was checked", async () => {
  const view = sample();
  for (const look of ["plan", "lanes"] as const) {
    const said = await shown(view, look, (d) => { d.at = "2025-03-08"; d.sel = "frambuesa"; });
    assert.ok(said.includes("DNS") && said.includes("Volver a hoy"), look);
    assert.ok(!said.includes("Raspberry Pi OS") && !said.includes("Responde"), look);
  }
});
