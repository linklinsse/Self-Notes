/**
 * NOTE-25: the export / import format. A zip holds one Markdown file per note, under `notes/`,
 * and `categories.json` (the colors). Each file starts with a front matter whose values are JSON,
 * which is also valid YAML:
 *
 *   ---
 *   title: "Courses"
 *   type: "list"
 *   categories: ["Maison"]
 *   favorite: true
 *   archived: false
 *   locked: false
 *   created: "2026-11-30T10:00:00.000Z"
 *   updated: "2026-11-30T10:05:00.000Z"
 *   ---
 *   - [ ] Lait
 *
 * Import also takes plain Markdown and text files (from other apps): the title is then the file
 * name, and a file made only of task items becomes a list.
 */
import { strToU8, zipSync } from 'fflate';
import { isEncryptedContent } from '../../lib/encrypted-content.js';

export type NoteType = 'text' | 'list';

export interface ExportNote {
  title: string;
  type: NoteType;
  content: string;
  locked: boolean;
  pinned: boolean;
  archived: boolean;
  categories: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ParsedNote {
  title: string;
  type: NoteType;
  content: string;
  locked: boolean;
  pinned: boolean;
  archived: boolean;
  categories: string[];
  createdAt: Date | null;
  updatedAt: Date | null;
}

const TITLE_MAX = 200;
const TASK_LINE = /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/;

/** A file name from a title: letters, digits, spaces and - _ kept, at most 60 characters. */
export function fileStem(title: string): string {
  const stem = title
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} _-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();
  return stem || 'Untitled';
}

export function noteToMarkdown(note: ExportNote): string {
  const meta: [string, unknown][] = [
    ['title', note.title],
    ['type', note.type],
    ['categories', note.categories],
    ['favorite', note.pinned],
    ['archived', note.archived],
    ['locked', note.locked],
    ['created', note.createdAt.toISOString()],
    ['updated', note.updatedAt.toISOString()],
  ];
  const head = meta.map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join('\n');
  return `---\n${head}\n---\n${note.content}`;
}

/** The export zip: notes/<title>.md (a number added to names used twice) and categories.json. */
export function buildExportZip(notes: ExportNote[], categories: { name: string; color: string }[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  for (const note of notes) {
    const stem = fileStem(note.title);
    let path = `notes/${stem}.md`;
    for (let n = 2; used.has(path.toLowerCase()); n++) path = `notes/${stem} (${n}).md`;
    used.add(path.toLowerCase());
    files[path] = strToU8(noteToMarkdown(note));
  }
  files['categories.json'] = strToU8(`${JSON.stringify(categories, null, 2)}\n`);
  return zipSync(files, { level: 6 });
}

/** A front matter value: JSON when it parses, else the raw text (plain YAML from other apps). */
function metaValue(raw: string): unknown {
  const text = raw.trim();
  try {
    return JSON.parse(text);
  } catch {
    return text.replace(/^(['"])(.*)\1$/, '$2');
  }
}

const asBool = (v: unknown) => v === true || v === 'true';
const asDate = (v: unknown) => {
  if (typeof v !== 'string') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Reads one file of an import. Throws an Error with a reason the user can read. */
export function parseNoteFile(name: string, text: string): ParsedNote {
  const source = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  let content = source;
  const meta: Record<string, unknown> = {};
  const front = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(source);
  if (front) {
    for (const line of front[1]!.split('\n')) {
      const at = line.indexOf(':');
      if (at > 0) meta[line.slice(0, at).trim()] = metaValue(line.slice(at + 1));
    }
    content = source.slice(front[0].length);
  }

  const base = name.split('/').pop()!.replace(/\.(md|markdown|txt)$/i, '');
  const title = (typeof meta.title === 'string' ? meta.title : base).slice(0, TITLE_MAX);
  const lines = content.split('\n').filter((l) => l.trim() !== '');
  const type: NoteType =
    meta.type === 'list' || meta.type === 'text'
      ? meta.type
      : lines.length > 0 && lines.every((l) => TASK_LINE.test(l) || /^\s{2,}\S/.test(l))
        ? 'list'
        : 'text';
  const locked = asBool(meta.locked);
  if (locked && !isEncryptedContent(content)) throw new Error('marked as locked, but its content is not encrypted');
  const categories = Array.isArray(meta.categories)
    ? meta.categories.filter((c): c is string => typeof c === 'string' && c.trim() !== '').map((c) => c.trim().slice(0, 40))
    : [];
  return {
    title,
    type,
    content,
    locked,
    pinned: asBool(meta.favorite),
    archived: asBool(meta.archived),
    categories: [...new Set(categories)],
    createdAt: asDate(meta.created),
    updatedAt: asDate(meta.updated),
  };
}
