import { useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, useRef, useState } from 'react';
import { transferApi } from '../../api/endpoints';
import { errorMessage } from '../../api/errors';
import { keys } from '../../api/queries';
import { useToast } from '../../components/Toast';
import { Button } from '../../components/ui';
import { platform } from '../../platform';
import { batches, readImportFiles } from './importFiles';

/** NOTE-25: download all my notes as a zip of Markdown files; import such files. */
export function TransferSection() {
  const toast = useToast();
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<{ name: string; reason: string }[]>([]);

  async function exportAll() {
    setExporting(true);
    try {
      const zip = await transferApi.exportZip();
      await platform.saveFile(`self-notes-${new Date().toISOString().slice(0, 10)}.zip`, zip);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setExporting(false);
    }
  }

  async function importPicked(e: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (picked.length === 0) return;
    setSkipped([]);
    let created = 0;
    const notImported: { name: string; reason: string }[] = [];
    try {
      setProgress('Reading the files…');
      const { files, categories } = await readImportFiles(picked);
      if (files.length === 0) {
        toast('No notes found: pick a .zip, .md or .txt file.', 'error');
        return;
      }
      const groups = batches(files);
      for (const [i, group] of groups.entries()) {
        setProgress(`Importing ${Math.min((i + 1) * group.length, files.length)} of ${files.length}…`);
        const result = await transferApi.importFiles({ files: group, categories });
        created += result.created;
        notImported.push(...result.skipped);
      }
      toast(`${created} ${created === 1 ? 'note' : 'notes'} imported`);
    } catch (err) {
      toast(created > 0 ? `${created} notes imported, then: ${errorMessage(err)}` : errorMessage(err), 'error');
    } finally {
      setProgress(null);
      setSkipped(notImported);
      if (created > 0) {
        void client.invalidateQueries({ queryKey: keys.notes });
        void client.invalidateQueries({ queryKey: keys.categories });
      }
    }
  }

  return (
    <div className="transfer">
      <p className="muted small">
        Export gives a .zip of your own notes, one Markdown file each, with their categories, favorites and archive.
        Import takes such a .zip, or Markdown and text files from other apps: each file becomes a new note, nothing is
        replaced. Locked notes stay locked, with their password.
      </p>
      <div className="row">
        <Button icon="archive" busy={exporting} onClick={() => void exportAll()}>
          Export my notes
        </Button>
        <Button icon="plus" busy={progress !== null} onClick={() => input.current?.click()}>
          Import notes
        </Button>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept=".zip,.md,.markdown,.txt,application/zip,text/markdown,text/plain"
          aria-label="Files to import"
          onChange={(e) => void importPicked(e)}
        />
      </div>
      {progress && (
        <p className="muted small" role="status">
          {progress}
        </p>
      )}
      {skipped.length > 0 && (
        <div className="transfer-skipped" role="alert">
          <p className="small">
            {skipped.length} {skipped.length === 1 ? 'file was' : 'files were'} not imported:
          </p>
          <ul className="small">
            {skipped.map((s) => (
              <li key={s.name}>
                {s.name}: {s.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
