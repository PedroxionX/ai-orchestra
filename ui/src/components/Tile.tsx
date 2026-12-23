import { Folder, FolderOpen, Layers, Unlink, User } from "lucide-react";
import { memo, type ReactNode } from "react";
import { ISSUE_ICONS, ISSUE_TITLES, lookOf, plural, subtitle, toneStyle } from "@/lib/look";
import { type FolderNode, nameOf, type Project } from "@/lib/project";
import type { FileGroup } from "@/types/FileGroup";
import type { Issue } from "@/types/Issue";
import type { ProjectFile } from "@/types/ProjectFile";

interface Marks {
  selected?: boolean;
  dimmed?: boolean;
  /** Position in which an agent reads it. */
  order?: number | undefined;
}

function Alert({ issues }: { issues: Issue[] | undefined }) {
  const first = issues?.[0];
  if (!first) return null;
  const Icon = ISSUE_ICONS[first.kind];
  return (
    <span className={`tile-alert ${first.severity}`} title={issues.map((i) => `${ISSUE_TITLES[i.kind]}: ${i.message}`).join("\n")}>
      <Icon />
    </span>
  );
}

function Frame({ className, color, badge, name, note, marks, issues, title, children }: {
  className: string;
  color?: string;
  badge: ReactNode;
  name: string;
  note: ReactNode;
  marks: Marks;
  issues?: Issue[] | undefined;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`tile ${className} ${marks.selected ? "selected" : ""} ${marks.dimmed ? "dimmed" : ""}`} style={toneStyle(color)} title={title}>
      {marks.order !== undefined && <span className="tile-order">{marks.order}</span>}
      <Alert issues={issues} />
      <div className="tile-head">
        <span className="tile-badge">{badge}</span>
        <span className="tile-name">
          <b>{name}</b>
          <small>{note}</small>
        </span>
      </div>
      {children}
    </div>
  );
}

export const FileTile = memo(function FileTile({ project, file, members = 0, note, ...marks }: Marks & {
  project: Project;
  file: ProjectFile;
  /** How many fields and methods to list; 0 hides them. */
  members?: number;
  note?: string | undefined;
}) {
  const look = lookOf(project, file);
  const card = members ? project.view.class_cards[file.path]?.[0] : undefined;
  const sections = card ? [card.fields, card.methods].filter((s) => s.length) : [];
  return (
    <Frame className={`shape-${look.shape}`} color={look.color} badge={look.badge ?? <look.icon />} name={nameOf(file.path)} note={note ?? subtitle(project, file)}
      marks={marks} issues={project.issues.get(file.path)} title={`${file.path}\n${look.kindName}`}>
      {sections.length > 0 && (
        <div className="tile-uml">
          {sections.map((lines, i) => (
            <div key={i}>{lines.slice(0, members).map((line, j) => <span key={j}>{line}</span>)}</div>
          ))}
        </div>
      )}
    </Frame>
  );
});

export const FolderTile = memo(function FolderTile({ project, node, open, note, ...marks }: Marks & { project: Project; node: FolderNode; open?: boolean; note?: string }) {
  const own = project.issues.get(node.path);
  return (
    <Frame className="folder" badge={open ? <FolderOpen /> : <Folder />} name={node.name || project.view.name}
      note={note ?? (own ? `${plural(node.total, "archivo")}, sin guía` : plural(node.total, "archivo"))} marks={marks} issues={own ?? (open ? undefined : nested(project, node))} title={node.path} />
  );
});

/** A closed folder shows that something inside needs attention. */
const nested = (project: Project, node: FolderNode) => {
  const list = project.issuesUnder(node.path);
  return list.length ? list : undefined;
};

export const GroupTile = memo(function GroupTile({ project, group, ...marks }: Marks & { project: Project; group: FileGroup }) {
  const kind = project.view.kinds[group.kind];
  return (
    <Frame className="shape-monton" color={kind?.color ?? "gris"} badge={<Layers />} name={nameOf(group.folder) || project.view.name}
      note={`${plural(group.count, "archivo")} ${group.extension ? `.${group.extension}` : ""}`} marks={marks} title={`${group.folder}\n${kind?.name ?? ""}`} />
  );
});

export function MissingTile({ path, note = "No existe", ...marks }: Marks & { path: string; note?: string }) {
  return <Frame className="missing" badge={<Unlink />} name={nameOf(path)} note={note} marks={marks} title={path} />;
}

export function OutsideTile({ path, note, ...marks }: Marks & { path: string; note: string }) {
  return <Frame className="shape-lleno" badge={<User />} name={nameOf(path)} note={note} marks={marks} title={path} />;
}
