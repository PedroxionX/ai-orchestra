import { ISSUE_ICONS, ISSUE_TITLES, shortPath } from "@/lib/look";
import type { Issue } from "@/types/Issue";

/** The core writes paths between backticks. */
export function Code({ text }: { text: string }) {
  return text.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));
}

export function IssueRow({ issue, onOpen, fix }: { issue: Issue; onOpen: (path: string) => void; fix?: boolean }) {
  const Icon = ISSUE_ICONS[issue.kind];
  return (
    <button type="button" className={`issue ${issue.severity}`} title={issue.path} onClick={() => onOpen(issue.path)}>
      <Icon />
      <span className="min-w-0 flex-1">
        <p>
          {ISSUE_TITLES[issue.kind]}: <b>{shortPath(issue.path)}</b>
          {issue.line !== null && `, línea ${issue.line}`}
        </p>
        <small><Code text={fix ? `${issue.message} ${issue.fix}` : issue.message} /></small>
      </span>
    </button>
  );
}
