import { type CSSProperties, type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { InlineMarkdown } from '../../markdown/Markdown';
import {
  type ItemLine,
  type Line,
  depthOf,
  firstLine,
  insertItem,
  insertItemAfter,
  items,
  moveItem,
  parseLines,
  removeItem,
  removeItemKeepChildren,
  serializeLines,
  shiftItem,
  updateItem,
  visibleItems,
} from '../../markdown/listModel';
import { platform } from '../../platform';
import { storage } from '../../platform/storage';

/** Keep the previous keys when the structure is unchanged, so rows and focus survive server updates. */
function reconcile(prev: Line[], next: Line[]): Line[] {
  return next.map((line, i) => {
    const old = prev[i];
    return old && old.kind === line.kind ? { ...line, key: old.key } : line;
  });
}

/**
 * NOTE-28: which items are folded, saved on this device per note, by their first line (it survives
 * moves and other people's edits; two items with the same first line fold together).
 */
function useFolded(foldKey: string | undefined) {
  const key = foldKey ? `sn.folded.${foldKey}` : null;
  const [folded, setFolded] = useState<Set<string>>(() => new Set(key ? (storage.getJson<string[]>(key) ?? []) : []));
  const toggle = (item: ItemLine) =>
    setFolded((prev) => {
      const next = new Set(prev);
      const id = firstLine(item.text);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      if (key) storage.set(key, next.size ? JSON.stringify([...next]) : null);
      return next;
    });
  return { isFolded: (item: ItemLine) => folded.has(firstLine(item.text)), toggle };
}

/**
 * NOTE-4: on phones (the Android app, touch screens), Enter starts a new line in the item, and
 * Enter on an empty last line starts the next item. With a keyboard, Enter starts the next item and
 * Shift+Enter a new line.
 */
const enterBreaksLine = () =>
  platform.kind === 'android' || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);

/** A text area as tall as its text. */
function ItemTextarea(props: React.ComponentProps<'textarea'>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [props.value]);
  return <textarea ref={ref} rows={1} {...props} />;
}

/**
 * NOTE-4 / NOTE-5 / NOTE-6: checklist UI over GFM task items. Items stay where they are when
 * checked; the order changes only by dragging the handle.
 */
export function ChecklistEditor({
  content,
  readOnly,
  onChange,
  onToggle,
  foldKey,
}: {
  /** NOTE-28: keeps folded items folded on this device (the note's id, or the share token). */
  foldKey?: string;
  content: string;
  readOnly: boolean;
  onChange: (content: string) => void;
  onToggle: (index: number, text: string, checked: boolean) => void;
}) {
  const [source, setSource] = useState(content);
  const [lines, setLines] = useState(() => parseLines(content));
  if (content !== source) {
    // Changed outside this editor (server update, checkbox toggle): re-parse.
    setSource(content);
    setLines(reconcile(lines, parseLines(content)));
  }
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);

  const all = items(lines);
  const { isFolded, toggle: toggleFold } = useFolded(foldKey);
  const rows = visibleItems(lines, isFolded);
  const visible = rows.map((r) => r.item);

  function commit(next: Line[]) {
    const text = serializeLines(next);
    setLines(next);
    setSource(text);
    onChange(text);
  }

  function addAfter(key: string | null, from: Line[] = lines) {
    const after = key ? items(from).find((l) => l.key === key) : undefined;
    const result = after
      ? insertItemAfter(from, after.key, isFolded(after))
      : insertItem(from, items(from).at(-1)?.key ?? null);
    commit(result.lines);
    setFocusKey(result.key);
  }

  /** Ends a multiline item typed on a phone: its trailing empty lines go, the next item starts. */
  function finishItem(line: ItemLine) {
    addAfter(line.key, updateItem(lines, line.key, { text: line.text.replace(/\n+$/, '') }));
  }

  function toggle(line: ItemLine) {
    // The server knows an item by its position and first line (multiline items, NOTE-4).
    onToggle(
      all.findIndex((l) => l.key === line.key),
      firstLine(line.text),
      !line.checked,
    );
  }

  function onTextChange(line: ItemLine, value: string) {
    // Phone keyboards may skip the keydown: Enter on the empty last line shows up here.
    if (enterBreaksLine() && value === `${line.text}\n` && line.text.endsWith('\n')) {
      finishItem(line);
      return;
    }
    commit(updateItem(lines, line.key, { text: value }));
  }

  /** NOTE-28: one level deeper or shallower, with the item's sub-items. */
  function shift(line: ItemLine, delta: 1 | -1) {
    const next = shiftItem(lines, line.key, delta);
    if (next !== lines) commit(next);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>, line: ItemLine) {
    const pos = visible.findIndex((l) => l.key === line.key);
    const { selectionStart, selectionEnd } = e.currentTarget;
    const onFirstLine = !line.text.slice(0, selectionStart).includes('\n');
    const onLastLine = !line.text.slice(selectionEnd).includes('\n');
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      if (e.shiftKey) return; // a new line in the item
      if (!enterBreaksLine()) {
        e.preventDefault();
        addAfter(line.key);
      } else if (selectionStart === line.text.length && (line.text === '' || line.text.endsWith('\n'))) {
        e.preventDefault();
        finishItem(line);
      }
    } else if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      shift(line, e.shiftKey ? -1 : 1);
    } else if (e.key === 'Backspace' && line.text === '' && depthOf(line) > 0) {
      // An empty sub-item first comes back one level, as in other editors.
      e.preventDefault();
      shift(line, -1);
    } else if (e.key === 'Backspace' && line.text === '') {
      e.preventDefault();
      const neighbour = visible[pos - 1] ?? visible[pos + 1];
      commit(removeItem(lines, line.key));
      setFocusKey(neighbour?.key ?? null);
    } else if (e.key === 'ArrowUp' && pos > 0 && onFirstLine) {
      e.preventDefault();
      setFocusKey(visible[pos - 1]!.key);
    } else if (e.key === 'ArrowDown' && pos < visible.length - 1 && onLastLine) {
      e.preventDefault();
      setFocusKey(visible[pos + 1]!.key);
    }
  }

  // Reorder by dragging the handle (pointer events: mouse and touch).
  function onDragStart(e: PointerEvent<HTMLSpanElement>, key: string) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setFocusKey(null);
    setDragKey(key);
  }

  function onDragMove(e: PointerEvent<HTMLSpanElement>) {
    if (!dragKey || !list.current) return;
    const rows = Array.from(list.current.querySelectorAll<HTMLElement>('[data-key]'));
    const target = rows.find((row) => {
      const box = row.getBoundingClientRect();
      return e.clientY >= box.top && e.clientY <= box.bottom;
    });
    const key = target?.dataset.key;
    if (key && key !== dragKey) commit(moveItem(lines, dragKey, key));
  }

  function renderRow({ item: line, depth, parent, hidden }: (typeof rows)[number]) {
    const editing = !readOnly && focusKey === line.key;
    const folded = hidden > 0;
    // Buttons that act on the item being typed in: keep the text area focused (touch too).
    const keepFocus = (e: React.MouseEvent | React.PointerEvent) => e.preventDefault();
    return (
      <li
        key={line.key}
        data-key={line.key}
        className={`check-item ${line.checked ? 'is-done' : ''} ${dragKey === line.key ? 'is-dragging' : ''}`}
        style={{ '--depth': Math.min(depth, 4) } as CSSProperties}
      >
        {!readOnly && (
          <span
            className="drag-handle"
            aria-hidden
            onPointerDown={(e) => onDragStart(e, line.key)}
            onPointerMove={onDragMove}
            onPointerUp={() => setDragKey(null)}
            onPointerCancel={() => setDragKey(null)}
          >
            <Icon name="grip" size={16} />
          </span>
        )}
        {parent ? (
          <button
            type="button"
            className={`item-fold ${folded ? 'is-folded' : ''}`}
            aria-expanded={!folded}
            aria-label={`${folded ? 'Show' : 'Hide'} the items under ${firstLine(line.text) || 'this item'}`}
            title={folded ? 'Show the items under it' : 'Hide the items under it'}
            onMouseDown={keepFocus}
            onClick={() => toggleFold(line)}
          >
            <Icon name="chevron" size={16} />
          </button>
        ) : (
          <span className="item-fold-space" aria-hidden />
        )}
        <input
          type="checkbox"
          className="checkbox"
          checked={line.checked}
          disabled={readOnly}
          onChange={() => toggle(line)}
          aria-label={`${line.checked ? 'Uncheck' : 'Check'} ${firstLine(line.text) || 'item'}`}
        />
        {editing ? (
          <ItemTextarea
            className="item-input"
            value={line.text}
            autoFocus
            aria-label="Item text"
            onChange={(e) => onTextChange(line, e.target.value)}
            onKeyDown={(e) => onKeyDown(e, line)}
            onBlur={() => setFocusKey((k) => (k === line.key ? null : k))}
          />
        ) : (
          <span
            className={`item-text ${line.text ? '' : 'is-empty'}`}
            tabIndex={readOnly ? undefined : 0}
            onFocus={() => !readOnly && setFocusKey(line.key)}
            onClick={(e) => {
              if (!readOnly && !(e.target as Element).closest('a')) setFocusKey(line.key);
            }}
          >
            {line.text ? <InlineMarkdown text={line.text} /> : 'Empty item'}
            {folded && <span className="item-hidden-count"> +{hidden}</span>}
          </span>
        )}
        {editing && (
          // NOTE-28: on touch screens there is no Tab key.
          <span className="item-shift">
            <button
              type="button"
              aria-label="Move out one level"
              title="Move out one level (Shift+Tab)"
              disabled={depth === 0}
              onMouseDown={keepFocus}
              onClick={() => shift(line, -1)}
            >
              <Icon name="outdent" size={16} />
            </button>
            <button
              type="button"
              aria-label="Move in one level"
              title="Move in one level (Tab)"
              onMouseDown={keepFocus}
              onClick={() => shift(line, 1)}
            >
              <Icon name="indent" size={16} />
            </button>
          </span>
        )}
        {!readOnly && (
          <button
            type="button"
            className="item-remove"
            aria-label="Remove item"
            title="Remove item"
            onMouseDown={keepFocus}
            onClick={() => commit(removeItemKeepChildren(lines, line.key))}
          >
            <Icon name="x" size={16} />
          </button>
        )}
      </li>
    );
  }

  if (all.length === 0 && readOnly) return <p className="muted">This list is empty.</p>;

  return (
    <div className="checklist">
      <ul className="check-items" ref={list}>
        {rows.map(renderRow)}
      </ul>
      {!readOnly && (
        <button type="button" className="add-item" onClick={() => addAfter(null)}>
          <Icon name="plus" size={18} />
          Add item
        </button>
      )}
    </div>
  );
}
