// Where a project is drawn: the room that the column leaves for it, and whether it is the one on screen.
// What is inside measures this, never the window.
import { type CSSProperties, createContext, useContext } from "react";

/** Below these widths some things are arranged in another way. The styles ask for them with `data-under`. */
const LIMITS = [1240, 1180, 1100];
export const under = (width: number) => LIMITS.filter((l) => width < l).join(" ");

/** Goes in the element that holds it. In the styles, `--vw` is what `1vw` would be if the window were this wide. */
export const roomProps = (width: number) => ({ "data-under": under(width), style: { "--vw": `${width / 100}px` } as CSSProperties });

export interface Room {
  width: number;
  /** The others stay as they were, but they don't read, don't listen and can't be touched. */
  shown: boolean;
  /** How many times it came on screen. What is common to all may have changed from another one. */
  visits: number;
}

export const RoomContext = createContext<Room>({ width: 0, shown: true, visits: 1 });
export const useRoom = () => useContext(RoomContext);
export const useShown = () => useContext(RoomContext).shown;
