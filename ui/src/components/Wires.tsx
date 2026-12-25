import { type RefObject, useEffect, useState } from "react";

export interface Link {
  from: string;
  to: string;
  tone?: "brand" | "error" | "piece";
  label?: string;
}

/** Whether it is in sight inside what scrolls, if it says that it hides it, with `data-clip`. */
function inSight(e: Element): boolean {
  const frame = e.closest("[data-clip]")?.getBoundingClientRect();
  const { top, bottom } = e.getBoundingClientRect();
  return !frame || (bottom > frame.top + 6 && top < frame.bottom - 6);
}

/** Curves between elements of a page marked with `data-wire`. The canvas has its own, faster ones. */
export function Wires({ host, links }: { host: RefObject<HTMLElement | null>; links: Link[] }) {
  const [paths, setPaths] = useState<{ d: string; link: Link; x: number; y: number }[]>([]);
  // Not a layout effect: those run before the parent's ref is set.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const update = () => {
      const base = el.getBoundingClientRect();
      const box = (name: string) => {
        const end = el.querySelector(`[data-wire="${CSS.escape(name)}"]`);
        return end && inSight(end) ? end.getBoundingClientRect() : undefined;
      };
      setPaths(
        links.flatMap((link) => {
          const [a, b] = [box(link.from), box(link.to)];
          if (!a || !b) return [];
          const [x1, x2] = [a.right - base.left, b.left - base.left - 3];
          const middle = (r: DOMRect) => r.top - base.top + r.height / 2;
          // The sheet is taller than the tiles: leave it at the height of whatever it leads to.
          const inside = (r: DOMRect, y: number) => r.height < 48 ? middle(r) : Math.min(r.bottom - base.top - 24, Math.max(r.top - base.top + 24, y));
          const [y1, y2] = a.height > b.height ? [inside(a, middle(b)), middle(b)] : [middle(a), inside(b, middle(a))];
          const reach = Math.max(14, (x2 - x1) / 2);
          return [{ d: `M${x1} ${y1}C${x1 + reach} ${y1} ${x2 - reach} ${y2} ${x2} ${y2}`, link, x: (x1 + x2) / 2, y: (y1 + y2) / 2 }];
        }),
      );
    };
    update();
    const watch = new ResizeObserver(update);
    watch.observe(el);
    for (const child of el.querySelectorAll("[data-wire]")) watch.observe(child);
    // A long text only draws what is near the screen, so an end may appear later.
    const drawn = new MutationObserver(update);
    drawn.observe(el, { childList: true, subtree: true });
    // Whatever is inside something that scrolls moves with it.
    el.addEventListener("scroll", update, { capture: true, passive: true });
    return () => {
      watch.disconnect();
      drawn.disconnect();
      el.removeEventListener("scroll", update, { capture: true });
    };
  }, [host, links]);
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
      {paths.map(({ d, link, x, y }) => {
        const color = link.tone === "error" ? "var(--error)" : link.tone === "brand" ? "var(--brand)" : link.tone === "piece" ? "var(--piece)" : "var(--line-2)";
        return (
          <g key={`${link.from}>${link.to}`}>
            <path d={d} fill="none" stroke={color} strokeWidth={link.tone ? 2.25 : 1.75} strokeDasharray={link.tone === "error" ? "5 5" : undefined} />
            <circle cx={d.split(" ").at(-2)} cy={d.split(" ").at(-1)} r={3} fill={color} />
            {link.label && <text x={x} y={y + 4} textAnchor="middle" fontSize={12} fontWeight={550} fill="var(--soft)" stroke="var(--canvas)" strokeWidth={6} paintOrder="stroke">{link.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}
