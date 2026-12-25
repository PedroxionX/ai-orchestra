// While a file is being dragged, says what happens if it is dropped there.
import { Ban, FileInput } from "lucide-react";
import { useEffect } from "react";
import { listenForFiles, useDragging } from "@/lib/drop";

export function DropGuide({ onNotice }: { onNotice: (text: string) => void }) {
  useEffect(() => listenForFiles(onNotice), [onNotice]);
  const dragging = useDragging();
  return (
    <div role="status" className="drop-guide">
      {dragging && <p className="glass" data-ok={dragging.ok}>{dragging.ok ? <FileInput aria-hidden /> : <Ban aria-hidden />}{dragging.says}</p>}
    </div>
  );
}
