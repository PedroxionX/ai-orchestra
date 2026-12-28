import { useMemo, useState } from "react";
import { Command, CommandDialog, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { iconNamed, lookOf, toneStyle } from "@/lib/look";
import { nameOf, parentOf, type Project } from "@/lib/project";
import { plain, wordsOf } from "@/lib/words";

const LIMIT = 40;

/** Every word must appear in the path. Matches in the name go first, then short paths. */
function search(paths: string[], query: string): string[] {
  const words = wordsOf(query);
  if (!words.length) return [];
  const found: [number, string][] = [];
  for (const path of paths) {
    const all = plain(path);
    if (!words.every((w) => all.includes(w))) continue;
    const name = plain(nameOf(path));
    const inName = words.filter((w) => name.includes(w)).length;
    found.push([(words.length - inName) * 1000 + (name.startsWith(words[0] ?? "") ? 0 : 200) + path.length, path]);
  }
  return found.sort((a, b) => a[0] - b[0]).slice(0, LIMIT).map((f) => f[1]);
}

export function SearchDialog({ project, open, onOpenChange, onPick, only, title = "Buscar" }: {
  project: Project;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (id: string) => void;
  /** To choose a file, and not to go somewhere. */
  only?: "files";
  title?: string;
}) {
  const [query, setQuery] = useState("");
  const paths = useMemo(() => [...project.files.keys(), ...(only ? [] : project.view.folders.filter(Boolean))], [project, only]);
  const results = useMemo(() => (open ? search(paths, query) : []), [paths, query, open]);
  return (
    <CommandDialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setQuery(""); }} title={title} description={only ? "Busca un archivo del proyecto" : "Busca un archivo o una carpeta del proyecto"} showCloseButton={false} className="top-[22%] translate-y-0 sm:max-w-[600px]">
      <Command shouldFilter={false}>
        <CommandInput value={query} onValueChange={setQuery} placeholder={only ? "Buscar un archivo del proyecto" : "Buscar archivo o carpeta"} />
        <CommandList>
          {query.trim() && <CommandEmpty>Nada con ese nombre.</CommandEmpty>}
          {results.map((path) => {
            const file = project.files.get(path);
            const look = file && lookOf(project, file);
            const Icon = look?.icon ?? iconNamed("folder");
            return (
              <CommandItem key={path} value={path} onSelect={() => { onPick(path); onOpenChange(false); setQuery(""); }}>
                <Icon className="size-4 shrink-0" style={{ ...toneStyle(look?.color), color: "var(--tone)" }} />
                <span className="shrink-0">{nameOf(path)}</span>
                <small className="ellipsis">{parentOf(path)}</small>
              </CommandItem>
            );
          })}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
