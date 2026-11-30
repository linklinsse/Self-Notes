/**
 * NOTE-25: reads what the user picked to import: zips (an export, or a folder of notes) and
 * Markdown or text files. The server reads the notes themselves; here they are only unpacked and
 * cut into batches small enough for one request.
 */
import { strFromU8, unzipSync } from 'fflate';

export interface ImportFile {
  name: string;
  content: string;
}
export interface ImportCategory {
  name: string;
  color: string;
}

const NOTE_FILE = /\.(md|markdown|txt)$/i;
const BATCH_FILES = 50;
const BATCH_BYTES = 4 * 1024 * 1024;

/** Note files and category colors found in the picked files. Other files are ignored. */
export async function readImportFiles(picked: File[]): Promise<{ files: ImportFile[]; categories: ImportCategory[] }> {
  const files: ImportFile[] = [];
  const categories: ImportCategory[] = [];
  for (const file of picked) {
    if (/\.zip$/i.test(file.name)) {
      const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
      for (const [path, bytes] of Object.entries(entries)) {
        if (path.startsWith('__MACOSX/') || path.endsWith('/')) continue;
        if (NOTE_FILE.test(path)) files.push({ name: path, content: strFromU8(bytes) });
        else if (path.split('/').pop() === 'categories.json') categories.push(...parseCategories(strFromU8(bytes)));
      }
    } else if (NOTE_FILE.test(file.name)) {
      files.push({ name: file.name, content: await file.text() });
    }
  }
  return { files, categories };
}

function parseCategories(json: string): ImportCategory[] {
  try {
    const list: unknown = JSON.parse(json);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (c): c is ImportCategory =>
        typeof c?.name === 'string' && c.name.trim() !== '' && typeof c?.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color),
    );
  } catch {
    return [];
  }
}

/** Groups of at most 50 files and about 4 MB, each sent in one request. */
export function batches(files: ImportFile[]): ImportFile[][] {
  const out: ImportFile[][] = [];
  let current: ImportFile[] = [];
  let size = 0;
  for (const file of files) {
    const bytes = file.content.length * 2;
    if (current.length > 0 && (current.length >= BATCH_FILES || size + bytes > BATCH_BYTES)) {
      out.push(current);
      current = [];
      size = 0;
    }
    current.push(file);
    size += bytes;
  }
  if (current.length > 0) out.push(current);
  return out;
}
