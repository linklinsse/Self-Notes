/**
 * NOTE-27: the Markdown toolbar. Each action turns the selection of the text area into a change:
 * replace `from`..`to` with `insert`, then select `selStart`..`selEnd`. Pure, so it is tested
 * without a browser; TextEditor applies it.
 */
export type FormatAction =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'heading'
  | 'bullet'
  | 'numbered'
  | 'task'
  | 'quote'
  | 'link'
  | 'codeblock';

export interface Edit {
  from: number;
  to: number;
  insert: string;
  selStart: number;
  selEnd: number;
}

const WRAP: Partial<Record<FormatAction, [string, string, string]>> = {
  // [before, after, placeholder]
  bold: ['**', '**', 'bold'],
  italic: ['*', '*', 'italic'],
  strike: ['~~', '~~', 'struck'],
  code: ['`', '`', 'code'],
};

const PREFIX: Partial<Record<FormatAction, (index: number) => string>> = {
  heading: () => '## ',
  bullet: () => '- ',
  numbered: (i) => `${i + 1}. `,
  task: () => '- [ ] ',
  quote: () => '> ',
};

/** What each prefix action recognizes at the start of a line (to remove it again). */
const PREFIX_RE: Partial<Record<FormatAction, RegExp>> = {
  heading: /^#{1,6} /,
  bullet: /^[-*+] (?!\[[ xX]\] )/,
  numbered: /^\d+[.)] /,
  task: /^[-*+] \[[ xX]\] /,
  quote: /^> ?/,
};

export function formatEdit(text: string, selStart: number, selEnd: number, action: FormatAction): Edit {
  const selected = text.slice(selStart, selEnd);

  const wrap = WRAP[action];
  if (wrap) {
    const [before, after, placeholder] = wrap;
    // Already wrapped just outside the selection: unwrap.
    if (text.slice(selStart - before.length, selStart) === before && text.slice(selEnd, selEnd + after.length) === after) {
      return {
        from: selStart - before.length,
        to: selEnd + after.length,
        insert: selected,
        selStart: selStart - before.length,
        selEnd: selEnd - before.length,
      };
    }
    const inner = selected || placeholder;
    return {
      from: selStart,
      to: selEnd,
      insert: `${before}${inner}${after}`,
      selStart: selStart + before.length,
      selEnd: selStart + before.length + inner.length,
    };
  }

  if (action === 'link') {
    const label = selected || 'text';
    const insert = `[${label}](https://)`;
    const urlStart = selStart + label.length + 3;
    return { from: selStart, to: selEnd, insert, selStart: urlStart, selEnd: urlStart + 'https://'.length };
  }

  if (action === 'codeblock') {
    const atLineStart = selStart === 0 || text[selStart - 1] === '\n';
    const lead = atLineStart ? '' : '\n';
    const body = selected || 'code';
    const insert = `${lead}\`\`\`\n${body}\n\`\`\`\n`;
    const start = selStart + lead.length + 4;
    return { from: selStart, to: selEnd, insert, selStart: start, selEnd: start + body.length };
  }

  // Line prefixes: on every line the selection touches. Removed when every line already has it.
  const prefix = PREFIX[action]!;
  const re = PREFIX_RE[action]!;
  const from = text.lastIndexOf('\n', selStart - 1) + 1;
  const endNl = text.indexOf('\n', selEnd > selStart && text[selEnd - 1] === '\n' ? selEnd - 1 : selEnd);
  const to = endNl === -1 ? text.length : endNl;
  const lines = text.slice(from, to).split('\n');
  const all = lines.every((l) => re.test(l));
  const changed = lines.map((line, i) => {
    if (all) return line.replace(re, '');
    // Another list marker or heading is replaced, not stacked: "- a" becomes "1. a".
    const bare = line.replace(/^(#{1,6} |[-*+] \[[ xX]\] |[-*+] |\d+[.)] |> ?)/, '');
    return `${prefix(i)}${bare}`;
  });
  const insert = changed.join('\n');
  const single = lines.length === 1;
  return {
    from,
    to,
    insert,
    // One line: keep the caret where it was in the text; several: select them all.
    selStart: single ? Math.max(from, selStart + insert.length - (to - from)) : from,
    selEnd: single ? Math.max(from, selEnd + insert.length - (to - from)) : from + insert.length,
  };
}

/** The text after an edit (used by tests and as a fallback). */
export function applyEdit(text: string, edit: Edit): string {
  return text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
}
