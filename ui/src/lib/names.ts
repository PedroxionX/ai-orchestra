// How the open projects are told apart: by name, by the folder they are in, and by two letters.

interface Named {
  root: string;
  name: string;
}

const parentsOf = (root: string) => root.split(/[\\/]/).filter(Boolean).slice(0, -1);

/** Where each one that shares its name with another is: the fewest folders that tell them apart. The rest are not here. */
export function placesOf(projects: readonly Named[]): ReadonlyMap<string, string> {
  const places = new Map<string, string>();
  for (const p of projects) {
    const others = projects.filter((o) => o.name === p.name && o.root !== p.root).map((o) => parentsOf(o.root));
    if (!others.length) continue;
    const mine = parentsOf(p.root);
    let n = 1;
    const last = (folders: string[]) => folders.slice(-n).join("/");
    while (n < mine.length && others.some((o) => last(o) === last(mine))) n++;
    places.set(p.root, last(mine) || "/");
  }
  return places;
}

/** They say nothing about a name. */
const SMALL = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "o", "para", "en", "con", "the", "of", "and", "for"]);

const wordsIn = (name: string) => {
  const all = name.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").match(/[\p{L}\p{N}]+/gu) ?? [];
  const main = all.filter((w) => !SMALL.has(w.toLowerCase()));
  return main.length ? main : all;
};

/** Two letters for each one, and never the same for two. Of the first and the last word: long names tend to start alike. */
export function initialsOf(projects: readonly Named[]): ReadonlyMap<string, string> {
  const places = placesOf(projects);
  const initials = new Map<string, string>();
  const taken = new Set<string>();
  for (const { root, name } of projects) {
    const words = wordsIn(`${places.get(root) ?? ""} ${name}`);
    const [first = "?", last = ""] = [words[0], words.length > 1 ? words.at(-1) : words[0]?.slice(1)];
    const head = first.charAt(0).toUpperCase();
    const options = [...last].map((c, n) => head + (words.length > 1 && n === 0 ? c.toUpperCase() : c.toLowerCase()));
    const mine = options.find((o) => !taken.has(o)) ?? options[0] ?? head;
    taken.add(mine);
    initials.set(root, mine);
  }
  return initials;
}
