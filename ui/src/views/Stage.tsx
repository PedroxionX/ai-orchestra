// One open project. It keeps everything it had while another is on screen, and does nothing meanwhile.
import { memo, useCallback, useMemo, useState } from "react";
import { coreOf, InProjectProvider } from "@/lib/core";
import { Project } from "@/lib/project";
import { type Room, RoomContext, roomProps } from "@/lib/room";
import { Phone } from "@/phone/Phone";
import type { OpenedProject } from "@/types/OpenedProject";
import { NetworkStage } from "@/network/NetworkStage";
import { Explorer, type Props as ExplorerProps } from "./Explorer";

interface Props extends Omit<ExplorerProps, "project" | "saved" | "onNotice" | "onCover"> {
  opened: OpenedProject;
  shown: boolean;
  phone: boolean;
  /** The room that there is for it. */
  width: number;
  onNotify: (root: string, text: string) => void;
  /** Whose mockup takes the whole window. */
  onCover: (change: (root: string | null) => string | null) => void;
  /** Where the person is, to go back there. */
  onFocus: (el: Element) => void;
}

function OneProject({ opened, shown, phone, width, onNotify, onCover, onFocus, ...rest }: Props) {
  const { root } = opened.view;
  const project = useMemo(() => new Project(opened.view), [opened.view]);
  const [room, setRoom] = useState<Room>({ width, shown, visits: Number(shown) });
  if (room.shown !== shown || (shown && room.width !== width)) setRoom({ shown, width: shown ? width : room.width, visits: room.visits + Number(shown && !room.shown) });
  const notice = useCallback((text: string) => onNotify(root, text), [onNotify, root]);
  const cover = useCallback((on: boolean) => onCover((now) => (on ? root : now === root ? null : now)), [onCover, root]);
  const common = { ...rest, project, onNotice: notice };
  return (
    <RoomContext value={room}>
      <InProjectProvider value={coreOf(root)}>
        {phone ? <div style={{ display: shown ? "contents" : "none" }}><Phone {...common} /></div>
          : <div className="stage" id={shown ? "project" : undefined} inert={!shown} {...roomProps(room.width)} onFocus={(e) => { if (e.currentTarget.contains(e.target)) onFocus(e.target); }}>{opened.view.network ? <NetworkStage {...common} saved={opened.canvas} onCover={cover} /> : <Explorer {...common} saved={opened.canvas} onCover={cover} />}</div>}
      </InProjectProvider>
    </RoomContext>
  );
}

/** What changes while it is out of sight waits until it is back. */
export const Stage = memo(OneProject, (a, b) => (!a.shown && !b.shown) || (Object.keys(b) as (keyof Props)[]).every((k) => k === "onFocus" || a[k] === b[k]));
