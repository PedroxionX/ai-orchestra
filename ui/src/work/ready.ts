// What every part of the section gets: the cards, what is in sight and what can be done.
import type { WorkBoard } from "@/types/WorkBoard";
import type { WorkCard } from "@/types/WorkCard";
import type { WorkEpic } from "@/types/WorkEpic";
import type { WorkLink } from "@/types/WorkLink";
import type { WorkTarget } from "@/types/WorkTarget";
import type { WorkView } from "@/types/WorkView";
import type { Work } from "./useWork";
import type { By } from "./work";

export interface Ready extends Omit<Work, "view"> {
  view: WorkView;
  board: WorkBoard;
  epicOf: ReadonlyMap<string, WorkEpic>;
  /** The ones that are work, in their order. */
  all: readonly WorkCard[];
  proposals: readonly WorkCard[];
  passes: (c: WorkCard) => boolean;
  filtering: boolean;
  by: By;
  /** Its card, if what is open is a card. */
  card: WorkCard | null;
  epic: WorkEpic | null;
  /** The room there is. */
  width: number;
  /** What can be linked. `null` until it is known. */
  targets: readonly WorkTarget[] | null;
  onGo: (link: WorkLink) => void;
}
