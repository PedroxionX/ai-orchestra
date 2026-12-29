// The way from here to the scripts that a person said are of tests. They run there, with the same question as always.
import { ChevronDown, Play } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { titleOf } from "@/scripts/scripts";
import type { Terminals } from "@/scripts/tabs";
import { Going, useChanges } from "@/scripts/Terminal";
import type { Script } from "@/types/Script";

export function RunTests({ scripts, terminals, onRun }: { scripts: readonly Script[]; terminals: Terminals; onRun: (id: string) => void }) {
  useChanges(terminals);
  const [first, ...rest] = scripts;
  if (!first) return null;
  const tab = scripts.map((s) => terminals.of(s.id)).find((t) => t?.alive);
  if (tab?.script && tab.run) {
    const { id, title } = tab.script;
    return <button type="button" className="btn shrink-0" title={`Ver cómo va ${title}`} onClick={() => onRun(id)}><Going run={tab.run} />Ver</button>;
  }
  if (!rest.length) return <button type="button" className="btn primary shrink-0" title={`Con ${titleOf(first)}. Antes te pregunta`} onClick={() => onRun(first.id)}><Play className="size-4" />Correr las pruebas</button>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" className="btn primary shrink-0"><Play className="size-4" />Correr las pruebas<ChevronDown className="size-4" /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {scripts.map((s) => <DropdownMenuItem key={s.id} onSelect={() => onRun(s.id)}><span>{titleOf(s)}</span><small>{s.id === s.file ? s.file : `${s.file}: ${s.name}`}</small></DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
