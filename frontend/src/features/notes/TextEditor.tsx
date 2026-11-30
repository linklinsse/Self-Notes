import { type ReactElement, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { type FormatAction, applyEdit, formatEdit } from '../../markdown/format';
import { MarkdownView, type TaskToggleHandler } from '../../markdown/Markdown';

/** NOTE-27: the toolbar buttons, in order. */
const TOOLS: { action: FormatAction; label: string; text: string; className?: string }[] = [
  { action: 'bold', label: 'Bold', text: 'B', className: 'is-bold' },
  { action: 'italic', label: 'Italic', text: 'I', className: 'is-italic' },
  { action: 'strike', label: 'Strikethrough', text: 'S', className: 'is-strike' },
  { action: 'heading', label: 'Heading', text: 'H' },
  { action: 'bullet', label: 'Bulleted list', text: '•' },
  { action: 'numbered', label: 'Numbered list', text: '1.' },
  { action: 'task', label: 'Checkbox', text: '☐' },
  { action: 'quote', label: 'Quote', text: '❝' },
  { action: 'link', label: 'Link', text: '🔗' },
  { action: 'code', label: 'Code', text: '</>', className: 'is-mono' },
  { action: 'codeblock', label: 'Code block', text: '{ }', className: 'is-mono' },
];

/** NOTE-3: Markdown editor with Edit and Preview modes. NOTE-16: checkboxes work in Preview. */
export function TextEditor({
  content,
  readOnly,
  onChange,
  onToggleTask,
  toolbarHost,
}: {
  /** Where the toolbar goes (the note's sticky head); in place when absent. */
  toolbarHost?: HTMLElement | null;
  content: string;
  readOnly: boolean;
  onChange: (content: string) => void;
  onToggleTask: TaskToggleHandler;
}) {
  const [mode, setMode] = useState<'edit' | 'preview'>(readOnly || content.trim() ? 'preview' : 'edit');
  const textarea = useRef<HTMLTextAreaElement>(null);
  const effectiveMode = readOnly ? 'preview' : mode;

  const withHost = (toolbar: ReactElement) => (toolbarHost ? createPortal(toolbar, toolbarHost) : toolbar);

  /**
   * NOTE-27: applies a toolbar action to the selection. insertText keeps the browser's undo
   * (Ctrl+Z) working; where it is missing, the new text is set directly.
   */
  function format(action: FormatAction) {
    const el = textarea.current;
    if (!el) return;
    const edit = formatEdit(el.value, el.selectionStart, el.selectionEnd, action);
    el.focus();
    el.setSelectionRange(edit.from, edit.to);
    const inserted = edit.insert
      ? document.execCommand('insertText', false, edit.insert)
      : document.execCommand('delete', false);
    if (!inserted) onChange(applyEdit(el.value, edit));
    requestAnimationFrame(() => el.setSelectionRange(edit.selStart, edit.selEnd));
  }

  // Grow the textarea with its content.
  useLayoutEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [content, effectiveMode]);

  return (
    <div className="text-editor">
      {!readOnly && (
        <div className="segmented segmented-small" aria-label="Editor mode">
          <button type="button" className={mode === 'edit' ? 'is-active' : ''} onClick={() => setMode('edit')}>
            Edit
          </button>
          <button type="button" className={mode === 'preview' ? 'is-active' : ''} onClick={() => setMode('preview')}>
            Preview
          </button>
        </div>
      )}

      {effectiveMode === 'edit' && withHost(
        <div className="md-toolbar" role="toolbar" aria-label="Formatting">
          {TOOLS.map((tool) => (
            <button
              key={tool.action}
              type="button"
              className={tool.className}
              aria-label={tool.label}
              title={tool.label}
              // Keep the text area's focus and selection.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => format(tool.action)}
            >
              {tool.text}
            </button>
          ))}
        </div>,
      )}

      {effectiveMode === 'edit' ? (
        <textarea
          ref={textarea}
          className="text-input"
          value={content}
          onChange={(e) => onChange(e.target.value)}
          placeholder={'Write in Markdown: # heading, **bold**, - list, [link](https://…)'}
          aria-label="Note content"
          autoFocus={!content}
        />
      ) : content.trim() ? (
        <div
          className={`preview ${readOnly ? '' : 'is-clickable'}`}
          onClick={(e) => {
            if (!readOnly && !(e.target as Element).closest('a, input')) setMode('edit');
          }}
        >
          <MarkdownView content={content} onToggleTask={readOnly ? undefined : onToggleTask} />
        </div>
      ) : (
        <p className="muted">This note is empty.</p>
      )}
    </div>
  );
}
