/**
 * Line model used by the checklist editor (NOTE-4, NOTE-5).
 * Items are edited; other lines ("raw") are kept in place, untouched.
 *
 * An item may span several lines (NOTE-4): its next lines are written indented under it, which
 * Markdown reads as part of the same list item:
 *   - [ ] Milk
 *     semi-skimmed, 2 bottles
 * In the model, `text` holds them all, joined by "\n". The first line alone identifies the item
 * for the server's toggle (`parseTaskItems`).
 */
import { FENCE_RE, TASK_RE } from './tasklist';

export type ItemLine = { kind: 'item'; key: string; checked: boolean; text: string; indent: string };
export type RawLine = { kind: 'raw'; key: string; text: string };
export type Line = ItemLine | RawLine;

let seq = 0;
export const newKey = () => `l${++seq}`;

export const isItem = (line: Line): line is ItemLine => line.kind === 'item';

/** Width of the leading whitespace, a tab counting as two spaces. */
const indentWidth = (line: string) => (/^\s*/.exec(line)?.[0] ?? '').replace(/\t/g, '  ').length;

export function parseLines(content: string): Line[] {
  if (content === '') return [];
  let inFence = false;
  const lines: Line[] = [];
  // The item that the next indented line continues, if any.
  let open: ItemLine | null = null;
  for (const raw of content.split('\n')) {
    const text = raw.replace(/\r$/, '');
    if (FENCE_RE.test(text)) {
      inFence = !inFence;
      open = null;
      lines.push({ kind: 'raw', key: newKey(), text: raw });
      continue;
    }
    const match = inFence ? null : TASK_RE.exec(text);
    if (match) {
      open = { kind: 'item', key: newKey(), checked: match[3] !== ' ', text: (match[4] ?? '').trim(), indent: match[1] ?? '' };
      lines.push(open);
    } else if (open && text.trim() !== '' && indentWidth(text) >= indentWidth(open.indent) + 2) {
      open.text += `\n${text.trim()}`;
    } else {
      open = null;
      lines.push({ kind: 'raw', key: newKey(), text: raw });
    }
  }
  return lines;
}

/** The first line of an item: what the server knows it by (`parseTaskItems`). */
export const firstLine = (text: string) => text.split('\n')[0]!.trim();

function serializeItem(item: ItemLine): string {
  const [first = '', ...more] = item.text.split('\n');
  const head = `${item.indent}- [${item.checked ? 'x' : ' '}] ${first.trim()}`.trimEnd();
  // Blank lines would end the item: they are dropped.
  const rest = more.map((l) => l.trim()).filter((l) => l !== '').map((l) => `${item.indent}  ${l}`);
  return [head, ...rest].join('\n');
}

export function serializeLines(lines: Line[]): string {
  return lines.map((l) => (l.kind === 'item' ? serializeItem(l) : l.text)).join('\n');
}

export function items(lines: Line[]): ItemLine[] {
  return lines.filter(isItem);
}

export function updateItem(lines: Line[], key: string, patch: Partial<Pick<ItemLine, 'checked' | 'text'>>): Line[] {
  return lines.map((l) => (l.key === key && isItem(l) ? { ...l, ...patch } : l));
}

/** Insert a new item after `afterKey` (or at the end). Returns the new lines and the new item's key. */
export function insertItem(lines: Line[], afterKey: string | null, text = ''): { lines: Line[]; key: string } {
  const after = afterKey ? lines.find((l) => l.key === afterKey) : undefined;
  const item: ItemLine = {
    kind: 'item',
    key: newKey(),
    checked: false,
    text,
    indent: after && isItem(after) ? after.indent : '',
  };
  const index = after ? lines.indexOf(after) + 1 : lines.length;
  return { lines: [...lines.slice(0, index), item, ...lines.slice(index)], key: item.key };
}

export function removeItem(lines: Line[], key: string): Line[] {
  return lines.filter((l) => l.key !== key);
}

const setIndent = (lines: Line[], key: string, indent: string): Line[] =>
  lines.map((l) => (l.key === key && isItem(l) ? { ...l, indent } : l));

/** NOTE-28: an item's level in the list: 0 for top items, 1 for their sub-items… (2 spaces each). */
export const depthOf = (item: ItemLine) => Math.floor(indentWidth(item.indent) / 2);

export const MAX_DEPTH = 4;

const withDepth = (item: ItemLine, depth: number): ItemLine => ({ ...item, indent: '  '.repeat(Math.max(0, depth)) });

/** NOTE-28: an item and the items under it (deeper, right after it), in order. */
export function subtree(lines: Line[], key: string): ItemLine[] {
  const list = items(lines);
  const at = list.findIndex((l) => l.key === key);
  if (at < 0) return [];
  const root = depthOf(list[at]!);
  let end = at + 1;
  while (end < list.length && depthOf(list[end]!) > root) end++;
  return list.slice(at, end);
}

export const hasChildren = (lines: Line[], key: string) => subtree(lines, key).length > 1;

/** Rewrites the items in a new order (and indents), raw lines keeping their places. */
function placeItems(lines: Line[], ordered: ItemLine[]): Line[] {
  let i = 0;
  return lines.map((l) => (isItem(l) ? ordered[i++]! : l));
}

/**
 * NOTE-28: one level deeper (delta 1) or shallower (-1), with the items under it. An item goes at
 * most one level below the item above it, and never below level MAX_DEPTH.
 */
export function shiftItem(lines: Line[], key: string, delta: 1 | -1): Line[] {
  const list = items(lines);
  const at = list.findIndex((l) => l.key === key);
  if (at < 0) return lines;
  const depth = depthOf(list[at]!);
  const block = subtree(lines, key);
  if (delta === -1 && depth === 0) return lines;
  if (delta === 1) {
    const above = list[at - 1];
    if (!above || depth + 1 > depthOf(above) + 1) return lines;
    if (Math.max(...block.map(depthOf)) + 1 > MAX_DEPTH) return lines;
  }
  const keys = new Set(block.map((l) => l.key));
  return placeItems(
    lines,
    list.map((l) => (keys.has(l.key) ? withDepth(l, depthOf(l) + delta) : l)),
  );
}

/** NOTE-28: removes one item; the items under it come up one level and stay where they are. */
export function removeItemKeepChildren(lines: Line[], key: string): Line[] {
  const below = new Set(subtree(lines, key).slice(1).map((l) => l.key));
  return removeItem(lines, key).map((l) => (isItem(l) && below.has(l.key) ? withDepth(l, depthOf(l) - 1) : l));
}

/**
 * Move an item, with the items under it, to the place of another item, at that item's level.
 * Moving down puts it after the target and its sub-items. Raw lines keep their positions.
 */
export function moveItem(lines: Line[], fromKey: string, toKey: string): Line[] {
  const list = items(lines);
  const from = list.findIndex((l) => l.key === fromKey);
  const to = list.findIndex((l) => l.key === toKey);
  if (from < 0 || to < 0 || from === to) return lines;
  const block = subtree(lines, fromKey);
  if (block.some((l) => l.key === toKey)) return lines; // not into its own sub-items
  const shift = depthOf(list[to]!) - depthOf(list[from]!);
  const moved = block.map((l) => withDepth(l, depthOf(l) + shift));
  const keys = new Set(block.map((l) => l.key));
  const rest = list.filter((l) => !keys.has(l.key));
  let target = rest.findIndex((l) => l.key === toKey);
  if (from < to) target += subtree(lines, toKey).length;
  return placeItems(lines, [...rest.slice(0, target), ...moved, ...rest.slice(target)]);
}

/**
 * NOTE-28: the items to show when `folded` items hide their sub-items. Each comes with its level
 * and whether it has sub-items.
 */
export function visibleItems(lines: Line[], folded: (item: ItemLine) => boolean) {
  const list = items(lines);
  const out: { item: ItemLine; depth: number; parent: boolean; hidden: number }[] = [];
  for (let i = 0; i < list.length; ) {
    const item = list[i]!;
    const size = subtree(lines, item.key).length;
    const fold = size > 1 && folded(item);
    out.push({ item, depth: depthOf(item), parent: size > 1, hidden: fold ? size - 1 : 0 });
    i += fold ? size : 1;
  }
  return out;
}

/**
 * NOTE-28: where Enter puts the next item: right after an item without sub-items, at its level;
 * first under an open item that has some; after the whole group of a folded one.
 */
export function insertItemAfter(lines: Line[], key: string, folded: boolean): { lines: Line[]; key: string } {
  const block = subtree(lines, key);
  if (block.length <= 1) return insertItem(lines, key);
  const parent = block[0]!;
  if (folded) {
    const result = insertItem(lines, block.at(-1)!.key);
    return { lines: setIndent(result.lines, result.key, parent.indent), key: result.key };
  }
  const result = insertItem(lines, parent.key);
  return { lines: setIndent(result.lines, result.key, '  '.repeat(depthOf(parent) + 1)), key: result.key };
}
