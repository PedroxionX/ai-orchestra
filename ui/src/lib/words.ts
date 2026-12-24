/** Without accents or capitals: this is how everything is searched. */
export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const wordsOf = (query: string) => plain(query).split(/\s+/).filter(Boolean);

/** The same text in parts: the ones that were searched for are true. */
export function lit(text: string, words: string[]): [string, boolean][] {
  // An accent of its own goes with its letter.
  const letters = text.match(/\P{M}\p{M}*|\p{M}+/gu) ?? [];
  let flat = "";
  /** Which letter each part of `flat` comes from. */
  const from: number[] = [];
  letters.forEach((letter, n) => {
    const base = plain(letter);
    flat += base;
    for (let i = 0; i < base.length; i++) from.push(n);
  });
  const on = letters.map(() => false);
  for (const w of words) for (let i = flat.indexOf(w); w && i >= 0; i = flat.indexOf(w, i + w.length)) for (let j = i; j < i + w.length; j++) on[from[j]!] = true;
  const parts: [string, boolean][] = [];
  letters.forEach((letter, n) => {
    const last = parts.at(-1);
    if (last && last[1] === on[n]) last[0] += letter;
    else parts.push([letter, on[n]!]);
  });
  return parts;
}
