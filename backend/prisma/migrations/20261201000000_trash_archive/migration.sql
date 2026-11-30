-- NOTE-22 / NOTE-23: trash (per note) and archive (per member).
-- Columns are added, no table is rebuilt: the CHECKs and the one-owner index stay in place.

-- NOTE-22: set when the owner moves the note to the trash; purged after TRASH_RETENTION_DAYS.
ALTER TABLE "notes" ADD COLUMN "trashed_at" DATETIME;
CREATE INDEX "notes_trashed_at_idx" ON "notes"("trashed_at");

-- NOTE-23: archived by this member only, like favorites.
ALTER TABLE "note_members" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;
