import { describe, expect, it } from 'vitest';
import {
  type Line,
  hasChildren,
  insertItemAfter,
  items,
  moveItem,
  parseLines,
  removeItemKeepChildren,
  serializeLines,
  shiftItem,
  subtree,
  visibleItems,
} from './listModel';

const valise = ['- [ ] Salle de bain', '  - [ ] Brosse', '  - [x] Savon', '- [ ] Habits', '  - [ ] Pulls', '    - [ ] Laine', '- [ ] Livre'].join('\n');

const keyOf = (lines: Line[], text: string) => items(lines).find((i) => i.text === text)!.key;
const outline = (lines: Line[]) => serializeLines(lines).split('\n');

describe('NOTE-28: sub-lists', () => {
  it('finds the items under an item', () => {
    const lines = parseLines(valise);
    expect(subtree(lines, keyOf(lines, 'Habits')).map((i) => i.text)).toEqual(['Habits', 'Pulls', 'Laine']);
    expect(hasChildren(lines, keyOf(lines, 'Salle de bain'))).toBe(true);
    expect(hasChildren(lines, keyOf(lines, 'Livre'))).toBe(false);
  });

  it('indents and outdents an item with its sub-items, one level below the item above at most', () => {
    const lines = parseLines(valise);
    // Habits goes under Salle de bain, and takes Pulls and Laine along.
    expect(outline(shiftItem(lines, keyOf(lines, 'Habits'), 1)).slice(3)).toEqual([
      '  - [ ] Habits',
      '    - [ ] Pulls',
      '      - [ ] Laine',
      '- [ ] Livre',
    ]);
    expect(outline(shiftItem(lines, keyOf(lines, 'Pulls'), -1)).slice(3, 6)).toEqual([
      '- [ ] Habits',
      '- [ ] Pulls',
      '  - [ ] Laine',
    ]);
    // Not deeper than one level under the item above, not above the top, the first item stays.
    expect(serializeLines(shiftItem(lines, keyOf(lines, 'Laine'), 1))).toBe(valise);
    expect(serializeLines(shiftItem(lines, keyOf(lines, 'Livre'), -1))).toBe(valise);
    expect(serializeLines(shiftItem(lines, keyOf(lines, 'Salle de bain'), 1))).toBe(valise);
  });

  it('moves an item with its sub-items, at the level of the place it takes', () => {
    const lines = parseLines(valise);
    expect(outline(moveItem(lines, keyOf(lines, 'Habits'), keyOf(lines, 'Salle de bain')))).toEqual([
      '- [ ] Habits',
      '  - [ ] Pulls',
      '    - [ ] Laine',
      '- [ ] Salle de bain',
      '  - [ ] Brosse',
      '  - [x] Savon',
      '- [ ] Livre',
    ]);
    // Down: after the target and its sub-items.
    expect(outline(moveItem(lines, keyOf(lines, 'Salle de bain'), keyOf(lines, 'Habits'))).slice(0, 4)).toEqual([
      '- [ ] Habits',
      '  - [ ] Pulls',
      '    - [ ] Laine',
      '- [ ] Salle de bain',
    ]);
    // Into a sub-list, at its level.
    expect(outline(moveItem(lines, keyOf(lines, 'Livre'), keyOf(lines, 'Brosse'))).slice(0, 3)).toEqual([
      '- [ ] Salle de bain',
      '  - [ ] Livre',
      '  - [ ] Brosse',
    ]);
    // Never into its own sub-items.
    expect(serializeLines(moveItem(lines, keyOf(lines, 'Habits'), keyOf(lines, 'Laine')))).toBe(valise);
  });

  it('folded items hide their sub-items', () => {
    const lines = parseLines(valise);
    const rows = visibleItems(lines, (i) => i.text === 'Habits');
    expect(rows.map((r) => [r.item.text, r.depth, r.parent, r.hidden])).toEqual([
      ['Salle de bain', 0, true, 0],
      ['Brosse', 1, false, 0],
      ['Savon', 1, false, 0],
      ['Habits', 0, true, 2],
      ['Livre', 0, false, 0],
    ]);
  });

  it('Enter: a new item under an open parent, after a folded group, else right after at the same level', () => {
    const lines = parseLines(valise);
    const after = (text: string, folded: boolean) => {
      const result = insertItemAfter(lines, keyOf(lines, text), folded);
      return outline(result.lines);
    };
    expect(after('Habits', false).slice(3, 5)).toEqual(['- [ ] Habits', '  - [ ]']);
    expect(after('Habits', true).slice(5)).toEqual(['    - [ ] Laine', '- [ ]', '- [ ] Livre']);
    expect(after('Brosse', false).slice(1, 3)).toEqual(['  - [ ] Brosse', '  - [ ]']);
  });

  it('removing an item brings the items under it up one level', () => {
    const lines = parseLines(valise);
    expect(outline(removeItemKeepChildren(lines, keyOf(lines, 'Habits'))).slice(3)).toEqual([
      '- [ ] Pulls',
      '  - [ ] Laine',
      '- [ ] Livre',
    ]);
  });
});
