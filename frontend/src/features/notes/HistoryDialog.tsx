import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { notesApi } from '../../api/endpoints';
import { errorMessage } from '../../api/errors';
import type { Note } from '../../api/types';
import { Dialog } from '../../components/Dialog';
import { Icon } from '../../components/Icon';
import { Button, CenteredSpinner, ErrorNote } from '../../components/ui';
import { relativeTime } from '../../lib/format';
import { MarkdownView } from '../../markdown/Markdown';

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * NOTE-24: earlier states of the note, newest first. Opening one shows it as it was; editors can
 * bring it back (`onRestore`), the current state then joins the history.
 */
export function HistoryDialog({
  open,
  onClose,
  note,
  onRestore,
}: {
  open: boolean;
  onClose: () => void;
  note: Note;
  /** Absent for viewers. Resolves once the note shows the restored state. */
  onRestore?: (revisionId: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const list = useQuery({
    queryKey: ['revisions', note.id, note.version],
    queryFn: () => notesApi.revisions(note.id),
    enabled: open,
  });
  const revision = useQuery({
    queryKey: ['revision', note.id, selected],
    queryFn: () => notesApi.revision(note.id, selected!),
    enabled: open && selected !== null,
  });

  const close = () => {
    setSelected(null);
    onClose();
  };

  async function restore() {
    if (!onRestore || !selected) return;
    setRestoring(true);
    try {
      await onRestore(selected);
      close();
    } finally {
      setRestoring(false);
    }
  }

  const author = (by: { username: string } | null) => (by ? by.username : 'a share link');

  return (
    <Dialog
      open={open}
      onClose={close}
      title={selected ? 'Earlier version' : 'History'}
      wide
      footer={
        selected ? (
          <>
            <Button variant="ghost" icon="back" onClick={() => setSelected(null)}>
              All versions
            </Button>
            {onRestore && (
              <Button variant="primary" icon="restore" busy={restoring} disabled={!revision.data} onClick={() => void restore()}>
                Restore this version
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {selected ? (
        revision.isPending ? (
          <CenteredSpinner />
        ) : revision.isError ? (
          <ErrorNote>{errorMessage(revision.error)}</ErrorNote>
        ) : (
          <div className="revision">
            <p className="muted small">
              {dateTime.format(new Date(revision.data.editedAt))} · {author(revision.data.editedBy)}
            </p>
            <h2 className={`revision-title ${revision.data.title ? '' : 'is-untitled'}`}>
              {revision.data.title || 'Untitled'}
            </h2>
            <MarkdownView content={revision.data.content} className="revision-content" />
          </div>
        )
      ) : list.isPending ? (
        <CenteredSpinner />
      ) : list.isError ? (
        <ErrorNote>{errorMessage(list.error)}</ErrorNote>
      ) : list.data.length === 0 ? (
        <p className="muted">
          No earlier version yet. While the note is edited, its previous state is kept every 10 minutes, and each time
          someone else edits it.
        </p>
      ) : (
        <ul className="revision-list">
          {list.data.map((r) => (
            <li key={r.id}>
              <button type="button" className="revision-row" onClick={() => setSelected(r.id)}>
                <span className="revision-row-head">
                  <strong>{relativeTime(r.editedAt)}</strong>
                  <span className="muted small">
                    {dateTime.format(new Date(r.editedAt))} · {author(r.editedBy)}
                  </span>
                </span>
                <span className="revision-row-preview">
                  {r.title && <em>{r.title} · </em>}
                  {r.preview || 'Empty'}
                </span>
                <Icon name="chevron" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
