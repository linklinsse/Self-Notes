import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router";
import type { NoteSummary } from "../../api/types";
import { Icon } from "../../components/Icon";
import { Progress } from "../../components/Progress";
import { relativeTime } from "../../lib/format";
import { CategoryChip } from "../categories/CategoryChip";
import { fitChecklist } from "./cardChecklist";

/**
 * NOTE-9 / NOTE-4: a list note's first items, one per line, multiline items on several lines.
 * The list takes the height of a text card's preview (fitChecklist): items are cut to the lines
 * they got, and the rest is counted in "+N more".
 */
function CardChecklist({
  items,
  total,
}: {
  items: NonNullable<NoteSummary["checklist"]>;
  total: number;
}) {
  const { shown, more } = fitChecklist(items, total);
  return (
    <ul className="card-checklist">
      {shown.map(({ item, lines }, i) => (
        <li key={i} className={item.checked ? "is-done" : ""}>
          <span
            className="card-check"
            aria-label={item.checked ? "Checked" : "Not checked"}
          >
            {item.checked && <Icon name="check" size={10} />}
          </span>
          <span className="card-check-text" style={{ WebkitLineClamp: lines }}>
            {item.text || "…"}
          </span>
        </li>
      ))}
      {more > 0 && <li className="card-checklist-more">+{more} more</li>}
    </ul>
  );
}

/**
 * A card of the grid. It opens the note; in the trash (NOTE-22) it opens nothing and shows
 * `actions` (restore, delete for good) instead.
 */
export function NoteCard({
  note,
  showOwner,
  actions,
}: {
  note: NoteSummary;
  showOwner: boolean;
  actions?: ReactNode;
}) {
  const accent = note.categories[0]?.color;
  // Older servers send no checklist: their cards keep the one-line preview.
  const checklist =
    !note.locked && note.checklist?.length ? note.checklist : null;
  const className = `note-card ${accent ? "has-accent" : ""} ${actions ? "is-static" : ""}`;
  const style = accent
    ? ({ "--card-accent": accent } as CSSProperties)
    : undefined;
  const body = (
    <>
      <div className="note-card-head">
        <h3 className={note.title ? "" : "is-untitled"}>
          {note.title || "Untitled"}
        </h3>
        <span className="note-card-icons">
          {note.locked && <Icon name="lock" size={16} label="Locked" />}
          {note.pinned && (
            <span className="is-favorite">
              <Icon name="starFilled" size={16} label="Favorite" />
            </span>
          )}
          {note.shared && <Icon name="users" size={16} label="Shared" />}
        </span>
      </div>

      {note.locked ? (
        <p className="note-card-preview is-locked">
          <Icon name="lock" size={14} />
          Locked with a password
        </p>
      ) : checklist ? (
        <CardChecklist
          items={checklist}
          total={note.items?.total ?? checklist.length}
        />
      ) : note.preview ? (
        <p className="note-card-preview">{note.preview}</p>
      ) : (
        <p className="note-card-preview is-empty">Empty note</p>
      )}

      {note.items && (
        <Progress checked={note.items.checked} total={note.items.total} />
      )}

      {note.categories.length > 0 && (
        <div className="chips">
          {note.categories.map((c) => (
            <CategoryChip key={c.id} name={c.name} color={c.color} small />
          ))}
        </div>
      )}

      <div className="note-card-meta">
        <Icon name={note.type === "list" ? "checklist" : "text"} size={14} />
        <span>
          {note.trashedAt
            ? `Deleted ${relativeTime(note.trashedAt)}`
            : relativeTime(note.updatedAt)}
        </span>
        {showOwner && <span>· {note.owner.username}</span>}
        {note.role === "viewer" && <span className="badge">read-only</span>}
      </div>
    </>
  );

  if (actions) {
    return (
      <article className={className} style={style}>
        {body}
        <div className="note-card-actions">{actions}</div>
      </article>
    );
  }
  return (
    <Link to={`/notes/${note.id}`} className={className} style={style}>
      {body}
    </Link>
  );
}
