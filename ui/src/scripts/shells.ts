// How each shell of the person is told from the others, without drawing it.

export interface Named {
  /** What it has running. */
  order: string | null;
  /** The folder where it is. In a network, the machine. */
  place: string;
}

const said = (one: Named) => one.order ?? one.place;

/** What runs in it or, if nothing does, where it is. The ones that repeat carry a number, in their order. */
export function shellName(one: Named, all: readonly Named[]): string {
  const same = all.filter((o) => said(o) === said(one));
  return same.length > 1 ? `${said(one)} ${same.indexOf(one) + 1}` : said(one);
}
