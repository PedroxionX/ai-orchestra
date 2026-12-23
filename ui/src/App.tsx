import { X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { core, messageOf } from "@/lib/core";
import { useTheme } from "@/lib/hooks";
import { Project } from "@/lib/project";
import type { Appearance } from "@/types/Appearance";
import type { OpenedProject } from "@/types/OpenedProject";
import type { Startup } from "@/types/Startup";
import { Explorer } from "@/views/Explorer";
import { StartScreen } from "@/views/StartScreen";

const DEFAULT: Appearance = { mode: "system", palette: "lagoon" };

export function App() {
  const [startup, setStartup] = useState<Startup | null>(null);
  const [opened, setOpened] = useState<OpenedProject | null>(null);
  const [opening, setOpening] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const appearance = startup?.appearance ?? DEFAULT;
  const theme = useTheme(appearance);
  const fail = useCallback((e: unknown) => setNotice(messageOf(e)), []);

  const refresh = useCallback(() => core.startup().then(setStartup, fail), [fail]);
  useEffect(() => void refresh(), [refresh]);

  useEffect(() => {
    const listening = core.onProjectChanged((view) => setOpened((o) => o && { ...o, view }));
    listening.catch(fail);
    return () => void listening.then((stop) => stop(), () => {});
  }, [fail]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  const open = useCallback(async (path: string) => {
    setOpening(true);
    setNotice(null);
    try {
      const project = await core.open(path);
      setOpened(project);
      if (project.watch_error) setNotice(`${project.watch_error} Los cambios no se verán solos.`);
      await refresh();
    } catch (e) {
      fail(e);
    } finally {
      setOpening(false);
    }
  }, [fail, refresh]);

  const choose = useCallback(async () => {
    try {
      const path = await core.chooseFolder();
      if (path) await open(path);
    } catch (e) {
      fail(e);
    }
  }, [fail, open]);

  const setAppearance = (next: Appearance) => {
    setStartup((s) => s && { ...s, appearance: next });
    core.saveAppearance(next).catch(fail);
  };

  const project = useMemo(() => opened && new Project(opened.view), [opened]);

  return (
    <>
      {project && opened ? (
        <Explorer key={project.view.root} project={project} saved={opened.canvas} home={startup?.home ?? ""} recent={startup?.recent ?? []} theme={theme}
          appearance={appearance} onAppearance={setAppearance} onOpen={open} onChoose={choose} onNotice={setNotice} />
      ) : (
        startup && <StartScreen startup={startup} busy={opening} onOpen={open} onChoose={choose} />
      )}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 grid place-items-center">
        {(notice || (opening && project)) && (
          <div className="glass pointer-events-auto flex max-w-[440px] items-center gap-3 py-2.5 pr-2 pl-4">
            <span className="selectable">{notice ?? "Abriendo el proyecto…"}</span>
            {notice && <button type="button" className="icon-btn" aria-label="Cerrar aviso" onClick={() => setNotice(null)}><X className="size-4" /></button>}
          </div>
        )}
      </div>
    </>
  );
}
