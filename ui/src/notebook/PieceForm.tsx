import { Check, Minus, Plus, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Switch } from "@/components/ui/switch";
import type { BlockView } from "@/types/BlockView";
import type { OptionSpec } from "@/types/OptionSpec";
import type { OptionValue } from "@/types/OptionValue";

type Values = BlockView["values"];

/** The same for the same values, whatever their order. */
const textOf = (values: Values) => JSON.stringify(Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1)));

/** The form comes entirely from what the piece declares. */
export function PieceForm({ options, values, onChange }: { options: OptionSpec[]; values: Values; onChange: (values: Values) => void }) {
  // Kept here while writing, so the answer to an earlier key never overwrites a later one.
  const [draft, setDraft] = useState(values);
  /** What was written and has not come back yet, oldest first. A late answer must not replace what was written after it. */
  const sent = useRef<string[]>([]);
  const last = useRef(textOf(values));
  useEffect(() => {
    const text = textOf(values);
    const at = sent.current.indexOf(text);
    sent.current = at < 0 ? [] : sent.current.slice(at + 1);
    if (at >= 0 || text === last.current) return;
    last.current = text;
    setDraft(values);
  }, [values]);

  const set = (name: string, value: OptionValue | undefined) => {
    const next = { ...draft };
    if (value === undefined) delete next[name];
    else next[name] = value;
    setDraft(next);
    last.current = textOf(next);
    sent.current.push(last.current);
    onChange(next);
  };
  if (!options.length) return <p className="text-soft">Esta pieza no tiene opciones.</p>;
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-3.5">
      {options.map((o) => <Field key={o.name} option={o} value={draft[o.name]} onChange={(v) => set(o.name, v)} />)}
    </div>
  );
}

function Field({ option: o, value, onChange }: { option: OptionSpec; value: OptionValue | undefined; onChange: (v: OptionValue | undefined) => void }) {
  const id = useId();
  if (o.kind === "yes_no") {
    return (
      <label className="flex w-full items-center gap-2.5" htmlFor={id}>
        <Switch id={id} checked={value === true} onCheckedChange={onChange} />{o.label}
      </label>
    );
  }
  const field = {
    number: () => <Stepper id={id} option={o} value={typeof value === "number" ? value : undefined} onChange={onChange} />,
    text: () => <input id={id} className="field selectable" value={String(value ?? "")} placeholder={example(o)} onChange={(e) => onChange(e.target.value)} />,
    long_text: () => <Growing id={id} value={String(value ?? "")} placeholder={example(o)} onChange={onChange} />,
    one: () => <One id={id} option={o} value={String(value ?? "")} onChange={onChange} />,
    several: () => <Several id={id} option={o} value={Array.isArray(value) ? value : []} onChange={onChange} />,
    list: () => <Items id={id} option={o} value={Array.isArray(value) ? value : []} onChange={onChange} />,
  }[o.kind];
  return (
    <div className={o.kind === "number" ? "" : "w-full"} role="group" aria-labelledby={`${id}-label`}>
      <label id={`${id}-label`} htmlFor={id} className="mb-1.5 flex items-baseline gap-1.5 text-[13px] font-semibold">
        {o.label}<small className="font-normal">{o.required ? "obligatoria" : "opcional"}</small>
      </label>
      {field()}
    </div>
  );
}

const example = (o: OptionSpec) => (o.example ? `Por ejemplo: ${o.example}` : "");

function Stepper({ id, option: o, value, onChange }: { id: string; option: OptionSpec; value: number | undefined; onChange: (v: number | "" | undefined) => void }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  useEffect(() => setText((t) => (Number(t) === value && t !== "" ? t : value === undefined ? "" : String(value))), [value]);
  const fit = (n: number) => Math.min(o.max ?? Infinity, Math.max(o.min ?? -Infinity, n));
  const step = (by: number) => onChange(value === undefined ? fit(o.min ?? 1) : fit(value + by));
  return (
    <div className="stepper">
      <button type="button" aria-label="Menos" disabled={value === undefined || (o.min !== null && value <= o.min)} onClick={() => step(-1)}><Minus className="size-4" /></button>
      <input id={id} className="selectable" inputMode="numeric" value={text} placeholder="–"
        onChange={(e) => {
          const next = e.target.value.replace(/[^\d-]/g, "");
          setText(next);
          // One that starts with a number is left blank by saying so.
          if (next === "") onChange(o.initial === null ? undefined : "");
          else if (/^-?\d{1,9}$/.test(next) && fit(Number(next)) === Number(next)) onChange(Number(next));
        }}
        onBlur={() => text && /^-?\d{1,9}$/.test(text) && onChange(fit(Number(text)))} />
      <button type="button" aria-label="Más" disabled={value !== undefined && o.max !== null && value >= o.max} onClick={() => step(1)}><Plus className="size-4" /></button>
    </div>
  );
}

/** What the piece suggests, and a last one to write something else. Touching a chosen one leaves it. */
function Choices({ options, chosen, own, onPick, onOwn }: { options: string[]; chosen: string[]; own: boolean; onPick: (v: string) => void; onOwn: () => void }): ReactNode {
  const choice = (name: string, on: boolean, onClick: () => void) => (
    <button type="button" key={name} className="choice" aria-pressed={on} onClick={onClick}>{on && <Check className="size-3.5" />}<span className="first-letter:uppercase">{name}</span></button>
  );
  return <div className="flex flex-wrap gap-2">{options.map((v) => choice(v, chosen.includes(v), () => onPick(v)))}{choice("Escribir otra", own, onOwn)}</div>;
}

interface Choosing<T> {
  id: string;
  option: OptionSpec;
  value: T;
  onChange: (v: T) => void;
}

function One({ id, option: o, value, onChange }: Choosing<string>) {
  // While writing, what matches a suggestion halfway stays in its field.
  const [writing, setWriting] = useState(false);
  const own = writing || (value !== "" && !o.values.includes(value));
  return (
    <div className="space-y-2">
      <Choices options={o.values} chosen={own ? [] : [value]} own={own}
        onPick={(v) => { setWriting(false); onChange(v === value && !own ? "" : v); }}
        onOwn={() => { setWriting(!own); onChange(""); }} />
      {own && <Growing id={id} focus={writing} aria-label={`${o.label}, otra`} value={value} placeholder={example(o)} onChange={onChange} />}
    </div>
  );
}

function Several({ id, option: o, value, onChange }: Choosing<string[]>) {
  const [writing, setWriting] = useState(false);
  const picked = value.filter((v) => o.values.includes(v));
  const others = value.filter((v) => !o.values.includes(v));
  const own = writing || others.length > 0;
  return (
    <div className="space-y-2">
      <Choices options={o.values} chosen={picked} own={own}
        onPick={(v) => onChange([...(picked.includes(v) ? picked.filter((x) => x !== v) : [...picked, v]), ...others])}
        onOwn={() => { setWriting(!own); if (own) onChange(picked); }} />
      {own && <Items id={id} option={o} value={others} onChange={(list) => onChange([...picked, ...list])} />}
    </div>
  );
}

/** Grows with what is written instead of scrolling inside. */
function Growing({ value, onChange, focus, onKeyDown, ...rest }: {
  value: string;
  onChange: (v: string) => void;
  focus?: boolean;
  id?: string;
  placeholder?: string;
  "aria-label"?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return <textarea ref={ref} rows={1} className="field selectable" value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} {...rest} />;
}

/** One text per item. Enter adds another. */
function Items({ id, option, value, onChange }: { id: string; option: OptionSpec; value: string[]; onChange: (v: string[]) => void }) {
  // The core drops empty items; here they are the ones being written.
  const [items, setItems] = useState(value.length ? value : [""]);
  const [focus, setFocus] = useState(-1);
  const sent = useRef(value.join("\0"));
  useEffect(() => {
    if (value.join("\0") === sent.current) return;
    sent.current = value.join("\0");
    setItems(value.length ? value : [""]);
  }, [value]);
  const set = (next: string[]) => {
    setItems(next);
    const full = next.map((t) => t.trim()).filter(Boolean);
    if (full.join("\0") === sent.current) return;
    sent.current = full.join("\0");
    onChange(full);
  };
  const add = (after: number) => {
    set(items.toSpliced(after + 1, 0, ""));
    setFocus(after + 1);
  };
  const drop = (i: number) => {
    set(items.length > 1 ? items.toSpliced(i, 1) : [""]);
    setFocus(Math.max(0, i - 1));
  };
  return (
    <div className="space-y-1.5">
      {items.map((t, i) => (
        <div key={i} className="flex items-start gap-1">
          <Growing {...(i === 0 ? { id } : {})} aria-label={`${option.label}, ${i + 1}`} value={t} placeholder={i === 0 ? example(option) : ""} focus={focus === i} onChange={(v) => set(items.with(i, v))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (t.trim()) add(i);
              } else if (e.key === "Backspace" && !t && items.length > 1) {
                e.preventDefault();
                drop(i);
              }
            }} />
          {(items.length > 1 || t) && <button type="button" className="icon-btn" aria-label={`Quitar ${i + 1}`} onClick={() => drop(i)}><X className="size-4" /></button>}
        </div>
      ))}
      <button type="button" className="btn plain h-8! px-2!" disabled={!items.at(-1)?.trim()} onClick={() => add(items.length - 1)}><Plus className="size-4" />Agregar otro</button>
    </div>
  );
}
