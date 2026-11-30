/**
 * NOTE-4: a checklist item is inline Markdown, but its lines may start like Markdown blocks
 * ("- 200 g flour", "1. mix", "# 3", "> quote", "---"). Rendered inline, those blocks would be
 * unwrapped and their line breaks lost: every line would end up on the first one. Their leading
 * mark is escaped, so each line stays a line, shown as it was typed.
 */
const BLOCK_STARTS: [RegExp, string][] = [
  // Thematic break or setext underline: "---", "***", "___", "===", "- - -".
  [/^(\s*)([-*_=])((?:\s*\2)*\s*)$/, "$1\\$2$3"],
  // Bullet: "- ", "+ ", "* " (not "*bold*").
  [/^(\s*)([-+*])(\s|$)/, "$1\\$2$3"],
  // Ordered list: "1. ", "2) ".
  [/^(\s*)(\d{1,9})([.)])(\s|$)/, "$1$2\\$3$4"],
  // Heading, quote, code fence.
  [/^(\s*)(#{1,6})(\s|$)/, "$1\\$2$3"],
  [/^(\s*)>/, "$1\\>"],
  [/^(\s*)(`{3,}|~{3,})/, "$1\\$2"],
];

export function escapeBlockStarts(text: string): string {
  return text
    .split("\n")
    .map((line) => {
      for (const [re, by] of BLOCK_STARTS)
        if (re.test(line)) return line.replace(re, by);
      return line;
    })
    .join("\n");
}
