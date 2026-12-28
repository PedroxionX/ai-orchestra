// Dragging a card with the mouse, a pen or a finger. Nothing is drawn again meanwhile: what moves is a copy.
import { type RefObject, useEffect, useRef } from "react";

export interface Drop {
  card: string;
  /** What the place says of itself: `state:…` or `epic:…`. */
  zone: string;
  /** The ones in sight there, without this one, and the one that will follow it. `null` if there is no order there. */
  among: { ids: string[]; before: string | null } | null;
}

const EDGE = 40;
const FAR = 6;

/** `layer` holds the copy and the line of where it will go. `there`: both are drawn, and not while the cards are being read. Returns whether what just ended was a drag, for the click that comes after. */
export function useDrag(host: RefObject<HTMLElement | null>, layer: RefObject<HTMLElement | null>, onDrop: (drop: Drop) => void, there: boolean) {
  const latest = useRef(onDrop);
  latest.current = onDrop;
  const dragged = useRef(false);
  useEffect(() => {
    const root = host.current;
    const over = layer.current;
    if (!root || !over) return;
    let held: { id: string; el: HTMLElement; x: number; y: number; dx: number; dy: number; copy: HTMLElement | null; line: HTMLElement; pointer: number } | null = null;
    let at = { x: 0, y: 0 };
    let zone: HTMLElement | null = null;
    let among: Drop["among"] = null;
    let frame = 0;

    const light = (next: HTMLElement | null) => {
      if (zone === next) return;
      zone?.removeAttribute("data-over");
      next?.setAttribute("data-over", "");
      zone = next;
    };
    const end = () => {
      cancelAnimationFrame(frame);
      light(null);
      over.replaceChildren();
      held?.el.removeAttribute("data-held");
      for (const el of root.querySelectorAll("[data-held]")) el.removeAttribute("data-held");
      document.body.classList.remove("wk-moving");
      held = null;
      among = null;
    };

    const look = () => {
      if (!held?.copy) return;
      const base = over.getBoundingClientRect();
      held.copy.style.transform = `translate(${at.x - base.left - held.dx}px, ${at.y - base.top - held.dy}px) rotate(1.5deg)`;
      const under = document.elementFromPoint(at.x, at.y);
      const next = under && root.contains(under) ? under.closest<HTMLElement>("[data-zone]") : null;
      light(next);
      among = null;
      held.line.hidden = true;
      if (!next || next.dataset.ordered === undefined) return;
      const grid = next.dataset.ordered === "grid";
      const cards = [...next.querySelectorAll<HTMLElement>("[data-card]")].filter((c) => c.dataset.card !== held!.id);
      const rects = cards.map((c) => c.getBoundingClientRect());
      const n = rects.findIndex((r) => at.y < r.top || (at.y < r.bottom && (grid ? at.x < r.left + r.width / 2 : at.y < r.top + r.height / 2)));
      among = { ids: cards.map((c) => c.dataset.card!), before: n < 0 ? null : cards[n]!.dataset.card! };
      const r = rects[n < 0 ? rects.length - 1 : n];
      if (!r) return;
      const { style } = held.line;
      held.line.hidden = false;
      const gap = 5;
      if (grid) Object.assign(style, { left: `${(n < 0 ? r.right + gap : r.left - gap) - base.left - 1.5}px`, top: `${r.top - base.top}px`, width: "3px", height: `${r.height}px` });
      else Object.assign(style, { left: `${r.left - base.left + 2}px`, top: `${(n < 0 ? r.bottom + gap : r.top - gap) - base.top - 1.5}px`, width: `${r.width - 4}px`, height: "3px" });
    };
    /** Near an edge it goes on by itself, also with the pointer still. */
    const scroll = () => {
      const near = (el: Element | null | undefined, across: boolean) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const [p, from, to] = across ? [at.x, r.left, r.right] : [at.y, r.top, r.bottom];
        const by = p < from + EDGE ? -10 : p > to - EDGE ? 10 : 0;
        const was = across ? el.scrollLeft : el.scrollTop;
        if (by) el.scrollBy(across ? by : 0, across ? 0 : by);
        return was !== (across ? el.scrollLeft : el.scrollTop);
      };
      const list = zone?.closest("[data-scrolls]") ?? zone?.querySelector("[data-scrolls]");
      const moved = [near(list, false), near(root.querySelector("[data-scrolls-across]"), true)];
      if (moved.some(Boolean)) look();
      frame = requestAnimationFrame(scroll);
    };

    const down = (e: PointerEvent) => {
      dragged.current = false;
      const target = e.target as HTMLElement;
      const el = target.closest<HTMLElement>("[data-card]");
      if (!el || e.button || held || target.closest("input, textarea, select, [data-still]")) return;
      // With a finger, a list is for scrolling. The desk doesn't scroll.
      if (e.pointerType === "touch" && !el.closest("[data-touch]")) return;
      held = { id: el.dataset.card!, el, x: e.clientX, y: e.clientY, dx: 0, dy: 0, copy: null, line: document.createElement("i"), pointer: e.pointerId };
    };
    const move = (e: PointerEvent) => {
      if (!held || e.pointerId !== held.pointer) return;
      at = { x: e.clientX, y: e.clientY };
      if (!held.copy) {
        if (Math.hypot(at.x - held.x, at.y - held.y) < FAR) return;
        const r = held.el.getBoundingClientRect();
        const width = Math.min(r.width, 320);
        held.dx = Math.min(held.x - r.left, width / 2);
        held.dy = Math.min(held.y - r.top, 40);
        held.copy = held.el.cloneNode(true) as HTMLElement;
        held.copy.removeAttribute("data-card");
        held.copy.style.width = `${width}px`;
        held.copy.className += " wk-copy";
        held.line.className = "wk-line";
        held.line.hidden = true;
        over.replaceChildren(held.line, held.copy);
        held.el.setAttribute("data-held", "");
        document.body.classList.add("wk-moving");
        getSelection()?.removeAllRanges();
        dragged.current = true;
        frame = requestAnimationFrame(scroll);
      }
      look();
    };
    const up = (e: PointerEvent) => {
      if (!held || e.pointerId !== held.pointer) return;
      const drop = held.copy && zone && { card: held.id, zone: zone.dataset.zone!, among };
      end();
      if (drop) latest.current(drop);
    };
    const away = () => { if (held) end(); };
    const keys = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !held?.copy) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      end();
    };
    root.addEventListener("pointerdown", down);
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", away);
    addEventListener("blur", away);
    addEventListener("keydown", keys, true);
    return () => {
      end();
      root.removeEventListener("pointerdown", down);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", away);
      removeEventListener("blur", away);
      removeEventListener("keydown", keys, true);
    };
  }, [host, layer, there]);
  return dragged;
}
