import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { healthApi } from "../../api/endpoints";
import { errorMessage } from "../../api/errors";
import {
  useDeleteNote,
  useEmptyTrash,
  useNoteList,
  useRestoreNote,
} from "../../api/queries";
import type { NoteSummary } from "../../api/types";
import { AppShell } from "../../components/AppShell";
import { ConfirmDialog } from "../../components/Dialog";
import { Icon } from "../../components/Icon";
import { useToast } from "../../components/Toast";
import {
  Button,
  CenteredSpinner,
  EmptyState,
  ErrorNote,
} from "../../components/ui";
import { NoteCard } from "./NoteCard";

/**
 * NOTE-22: the user's own notes in the trash, most recently deleted first. Each can be restored
 * or deleted for good; the server deletes them for good after TRASH_RETENTION_DAYS.
 */
export function TrashPage() {
  const list = useNoteList({ scope: "mine", view: "trash", limit: 50 });
  const health = useQuery({ queryKey: ["health"], queryFn: healthApi.get });
  const restore = useRestoreNote();
  const remove = useDeleteNote();
  const empty = useEmptyTrash();
  const toast = useToast();
  const [confirm, setConfirm] = useState<NoteSummary | "all" | null>(null);

  const notes = list.data?.pages.flatMap((p) => p.items) ?? [];
  const days = health.data?.trashRetentionDays;

  async function run(action: () => Promise<unknown>, done: string) {
    try {
      await action();
      toast(done);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setConfirm(null);
    }
  }

  return (
    <AppShell
      bar={
        <>
          <Link
            to="/"
            className="icon-btn"
            aria-label="Back to notes"
            title="Back to notes"
          >
            <Icon name="back" />
          </Link>
          <h1 className="topbar-title">Trash</h1>
          <span className="spacer" />
          {notes.length > 0 && (
            <Button
              variant="ghost"
              icon="trash"
              onClick={() => setConfirm("all")}
            >
              Empty trash
            </Button>
          )}
        </>
      }
    >
      <p className="muted small trash-notice">
        {days === undefined
          ? "Notes in the trash are deleted for good after a few days."
          : `Notes in the trash are deleted for good after ${days} ${days === 1 ? "day" : "days"}.`}{" "}
        People you shared them with and share links lose them until you restore
        them.
      </p>

      {list.isPending ? (
        <CenteredSpinner />
      ) : list.isError ? (
        <ErrorNote>{errorMessage(list.error)}</ErrorNote>
      ) : notes.length === 0 ? (
        <EmptyState icon="trash" title="The trash is empty">
          <p>Notes you delete wait here before they are gone for good.</p>
        </EmptyState>
      ) : (
        <>
          <div className="note-grid">
            {notes.map((n) => (
              <NoteCard
                key={n.id}
                note={n}
                showOwner={false}
                actions={
                  <>
                    <Button
                      icon="restore"
                      onClick={() =>
                        void run(
                          () => restore.mutateAsync(n.id),
                          "Note restored",
                        )
                      }
                    >
                      Restore
                    </Button>
                    <Button
                      variant="ghost"
                      icon="x"
                      aria-label="Delete for good"
                      onClick={() => setConfirm(n)}
                    >
                      Delete
                    </Button>
                  </>
                }
              />
            ))}
          </div>
          {list.hasNextPage && (
            <div className="centered">
              <Button
                onClick={() => list.fetchNextPage()}
                busy={list.isFetchingNextPage}
              >
                Load more
              </Button>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm === "all" ? "Empty the trash?" : "Delete this note for good?"
        }
        message={
          confirm === "all"
            ? "Every note in the trash is deleted for good. This cannot be undone."
            : "It is deleted for good, for everyone it was shared with. This cannot be undone."
        }
        confirmLabel={confirm === "all" ? "Empty trash" : "Delete for good"}
        danger
        busy={empty.isPending || remove.isPending}
        onConfirm={() =>
          void (confirm === "all"
            ? run(() => empty.mutateAsync(), "Trash emptied")
            : confirm &&
              run(
                () =>
                  remove.mutateAsync({ noteId: confirm.id, permanent: true }),
                "Note deleted",
              ))
        }
        onClose={() => setConfirm(null)}
      />
    </AppShell>
  );
}
