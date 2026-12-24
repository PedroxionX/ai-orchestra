// What the screens of a phone are made of.
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { goBack, useBackCloses } from "./screens";

/** It stays mounted while hidden, so nothing that was being written is lost. */
export const Screen = ({ hidden, label, children }: { hidden?: boolean; label: string; children: ReactNode }) => (
  <section className="phone-screen" aria-label={label} style={hidden ? { visibility: "hidden" } : undefined} inert={hidden}>{children}</section>
);

export const Head = ({ title, sub, onBack = goBack, children }: { title: ReactNode; sub?: ReactNode; onBack?: () => void; children?: ReactNode }) => (
  <header className="phone-head">
    <button type="button" className="icon-btn" aria-label="Volver" onClick={onBack}><ChevronLeft className="size-5" /></button>
    <div className="min-w-0 flex-1">{typeof title === "string" ? <h1 className="ellipsis">{title}</h1> : title}{sub && <small className="block">{sub}</small>}</div>
    {children}
  </header>
);

export function Seg<T extends string>({ label, names, at, onPick }: { label: string; names: Record<T, ReactNode>; at: T; onPick: (to: T) => void }) {
  return (
    <div className="seg phone-seg" role="group" aria-label={label}>
      {(Object.keys(names) as T[]).map((id) => <button type="button" key={id} aria-pressed={id === at} onClick={() => onPick(id)}>{names[id]}</button>)}
    </div>
  );
}

/** Where each list was left. */
const places = new Map<string, number>();

export function Body({ id, children }: { id: string; children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = places.get(id) ?? 0;
  }, [id]);
  return <div ref={body} className="phone-body" onScroll={(e) => places.set(id, e.currentTarget.scrollTop)}>{children}</div>;
}

export const Row = ({ icon: Icon, name, about, style, onClick }: { icon: LucideIcon; name: ReactNode; about?: ReactNode; style?: CSSProperties; onClick: () => void }) => (
  <button type="button" className="phone-row" style={style} onClick={onClick}>
    <Icon /><span className="min-w-0 flex-1"><b>{name}</b>{about && <small>{about}</small>}</span><ChevronRight />
  </button>
);

/** Goes up over the screen, which stays in sight behind it. It is dragged by its head. */
export function Sheet({ label, head, children, start = 1, onClose }: { label: string; head: ReactNode; children: ReactNode; start?: 1 | 2; onClose: () => void }) {
  const sheet = useRef<HTMLElement>(null);
  const [at, setAt] = useState<0 | 1 | 2>(start);
  /** While it is being dragged. */
  const [height, setHeight] = useState<number | null>(null);
  const dragged = useRef(false);
  useBackCloses(true, onClose);

  const drag = (e: React.PointerEvent) => {
    const el = sheet.current;
    if (!el?.parentElement || (e.target as Element).closest("button:not(.phone-grab), input")) return;
    const [from, was, all] = [e.clientY, el.offsetHeight, el.parentElement.offsetHeight];
    const stops = [138, all * 0.52, all - 66] as const;
    let to = was;
    dragged.current = false;
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      dragged.current ||= Math.abs(m.clientY - from) > 6;
      to = Math.min(stops[2], Math.max(stops[0], was + from - m.clientY));
      if (dragged.current) setHeight(to);
    };
    const end = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return;
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      if (!dragged.current) return;
      setHeight(null);
      setAt(([0, 1, 2] as const).reduce((a, b) => (Math.abs(stops[b] - to) < Math.abs(stops[a] - to) ? b : a)));
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  };
  return (
    <aside ref={sheet} className="phone-sheet" data-at={at} data-dragging={height !== null || undefined} style={height === null ? undefined : { height }} aria-label={label}
      // The keyboard takes half of the screen.
      onFocus={(e) => e.target.matches("input, textarea, [contenteditable]") && setAt(2)}>
      <div className="phone-lift" onPointerDown={drag}>
        <button type="button" className="phone-grab" aria-label="Subir o bajar el panel" onClick={() => (dragged.current ? (dragged.current = false) : setAt(at === 0 ? 1 : at === 1 ? 2 : 0))} />
        <header>{head}</header>
      </div>
      <div className="phone-sheet-body">{children}</div>
    </aside>
  );
}
