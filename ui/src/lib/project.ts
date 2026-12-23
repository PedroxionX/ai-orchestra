// Lookups over what the core sends. No rules live here: kinds, issues and connections come ready.
import type { Connection } from "../types/Connection.ts";
import type { FileGroup } from "../types/FileGroup.ts";
import type { Issue } from "../types/Issue.ts";
import type { ProjectFile } from "../types/ProjectFile.ts";
import type { ProjectView } from "../types/ProjectView.ts";

/** A folder. One with nothing but a single subfolder is merged with it, so `src/main/java` is one node. */
export interface FolderNode {
  path: string;
  name: string;
  children: FolderNode[];
  files: ProjectFile[];
  groups: FileGroup[];
  /** Files inside, at any depth. */
  total: number;
  hasContext: boolean;
}

export type Item =
  | { type: "folder"; id: string; node: FolderNode }
  | { type: "file"; id: string; file: ProjectFile }
  | { type: "group"; id: string; group: FileGroup };

export const parentOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const isInside = (path: string, folder: string) => folder === "" || path.startsWith(`${folder}/`);
export const groupId = (g: { folder: string; kind: string; extension: string }) => `${g.folder}|${g.kind}|${g.extension}`;
const extensionOf = (path: string) => /[^/]\.([^./]*)$/.exec(path)?.[1] ?? "";

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export class Project {
  readonly view: ProjectView;
  readonly root: FolderNode;
  readonly files = new Map<string, ProjectFile>();
  readonly folders = new Map<string, FolderNode>();
  readonly groups = new Map<string, FileGroup>();
  readonly outgoing = new Map<string, Connection[]>();
  readonly incoming = new Map<string, Connection[]>();
  readonly issues = new Map<string, Issue[]>();
  readonly kindCounts = new Map<string, number>();

  constructor(view: ProjectView) {
    this.view = view;
    for (const g of view.groups) this.groups.set(groupId(g), g);
    for (const c of view.connections) {
      push(this.outgoing, c.from, c);
      push(this.incoming, c.to, c);
    }
    for (const i of view.issues) push(this.issues, i.path, i);

    const raw = new Map<string, FolderNode>();
    const folder = (path: string): FolderNode => {
      let node = raw.get(path);
      if (!node) {
        node = { path, name: nameOf(path), children: [], files: [], groups: [], total: 0, hasContext: false };
        raw.set(path, node);
        if (path) folder(parentOf(path)).children.push(node);
      }
      return node;
    };
    folder("");
    view.folders.forEach(folder);
    for (const f of view.files) {
      this.files.set(f.path, f);
      this.kindCounts.set(f.kind, (this.kindCounts.get(f.kind) ?? 0) + 1);
      folder(parentOf(f.path)).files.push(f);
    }
    for (const g of view.groups) folder(g.folder).groups.push(g);
    this.root = this.compact(folder(""));
  }

  private compact(node: FolderNode): FolderNode {
    const merged = [node.path];
    while (node.path && node.children.length === 1 && !node.files.length && node.children[0]) {
      const child = node.children[0];
      node = { ...child, name: `${node.name}/${child.name}` };
      merged.push(node.path);
    }
    node.children = node.children.map((c) => this.compact(c)).sort((a, b) => a.name.localeCompare(b.name));
    node.total = node.files.length + node.children.reduce((sum, c) => sum + c.total, 0);
    node.hasContext = node.files.some((f) => f.kind === "contexto") || node.children.some((c) => c.hasContext);
    for (const path of merged) this.folders.set(path, node);
    return node;
  }

  /** Files shown one by one: those not gathered in a group. */
  loose(node: FolderNode): ProjectFile[] {
    return node.groups.length ? node.files.filter((f) => !this.groupOf(f.path)) : node.files;
  }

  groupOf(path: string): FileGroup | undefined {
    const file = this.files.get(path);
    return file && this.groups.get(groupId({ folder: parentOf(path), kind: file.kind, extension: extensionOf(path) }));
  }

  filesIn(group: FileGroup): ProjectFile[] {
    const id = groupId(group);
    return (this.folders.get(group.folder)?.files ?? []).filter((f) => {
      const g = this.groupOf(f.path);
      return g && groupId(g) === id;
    });
  }

  find(id: string): Item | undefined {
    const file = this.files.get(id);
    if (file) return { type: "file", id, file };
    const node = this.folders.get(id);
    if (node) return { type: "folder", id: node.path, node };
    const group = this.groups.get(id);
    return group && { type: "group", id, group };
  }

  /** The folder nodes above a path, from the outside in, without the root. */
  ancestors(path: string): FolderNode[] {
    const list: FolderNode[] = [];
    for (let p = parentOf(path); p; p = parentOf(p)) {
      const node = this.folders.get(p);
      if (node && node.path !== path && !list.includes(node)) list.unshift(node);
    }
    return list;
  }

  /** Issues in a path or anywhere below it. */
  issuesUnder(path: string): Issue[] {
    return this.view.issues.filter((i) => i.path === path || isInside(i.path, path));
  }
}
