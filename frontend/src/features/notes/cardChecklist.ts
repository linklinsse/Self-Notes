/**
 * NOTE-9 / NOTE-21: a list card is as tall as a text card. Its checklist gets the same height as
 * the 4 lines of a text preview: CARD_CHECKLIST_LINES lines of its smaller text, "+N more"
 * included. Items take the lines they need (a multiline item, its lines; at most 3), in order,
 * until the budget is spent; each is cut to the lines it got.
 */
export const CARD_CHECKLIST_LINES = 5;
const MAX_ITEM_LINES = 3;

export type CardItem = { checked: boolean; text: string };

export function fitChecklist<T extends CardItem>(
  items: readonly T[],
  total: number,
  budget = CARD_CHECKLIST_LINES,
): { shown: { item: T; lines: number }[]; more: number } {
  const shown: { item: T; lines: number }[] = [];
  let left = budget;
  for (const [i, item] of items.entries()) {
    // Keep a line for "+N more" while items remain after this one.
    const room = left - (total > i + 1 ? 1 : 0);
    if (room < 1) break;
    const need = Math.min(item.text.split("\n").length, MAX_ITEM_LINES);
    const lines = Math.min(need, room);
    shown.push({ item, lines });
    left -= lines;
  }
  return { shown, more: Math.max(0, total - shown.length) };
}
