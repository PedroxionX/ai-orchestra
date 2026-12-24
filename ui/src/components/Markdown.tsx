import { memo, useMemo } from "react";
import Reader, { type Components } from "react-markdown";
import gfm from "remark-gfm";
import type { FileContent } from "@/types/FileContent";
import { nameOf } from "@/lib/project";

/** As the core writes the addresses of links. */
export const decode = (href: string) => {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
};

/**
 * Shows a file's text. The content is data: HTML shows as text, images are not loaded
 * and web links do not open.
 */
export const Markdown = memo(function Markdown({ text, targets, onOpen, compact }: {
  text: string;
  targets: FileContent["link_targets"];
  onOpen: (path: string) => void;
  compact?: boolean;
}) {
  const [front, body] = useMemo(() => {
    const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
    return m ? [m[1] ?? "", text.slice(m[0].length)] : ["", text];
  }, [text]);
  const components = useMemo<Components>(
    () => ({
      a({ href = "", children }) {
        const target = targets[decode(href)];
        if (target?.status === "exists") return <button type="button" className="doc-link" title={target.path} onClick={() => onOpen(target.path)}>{children}</button>;
        if (target?.status === "missing") return <span className="doc-link broken" title={`No existe: ${target.path}`}>{children}</span>;
        const why = target?.status === "hidden" ? "No se muestra: puede tener secretos" : target ? `Fuera del proyecto: ${target.path}` : href;
        return <span className="doc-link idle" title={why}>{children}</span>;
      },
      img: ({ alt, src }) => <span className="tag">Imagen: {alt || nameOf(String(src ?? ""))}</span>,
    }),
    [targets, onOpen],
  );
  return (
    <div className={`prose selectable ${compact ? "compact" : ""}`}>
      {front && <pre>{front}</pre>}
      <Reader remarkPlugins={[gfm]} components={components}>{body}</Reader>
    </div>
  );
});

export const isMarkdown = (path: string) => /\.(md|mdx|mdc|markdown)$/i.test(path);
