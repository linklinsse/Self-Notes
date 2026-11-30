import { describe, expect, it } from "vitest";
import { CARD_CHECKLIST_LINES, fitChecklist } from "./cardChecklist";

const item = (text: string) => ({ checked: false, text });
const lines = (r: ReturnType<typeof fitChecklist>) =>
  r.shown.map((s) => s.lines);
const used = (r: ReturnType<typeof fitChecklist>) =>
  lines(r).reduce((a, b) => a + b, 0) + (r.more ? 1 : 0);

describe("NOTE-9 NOTE-21: a list card is as tall as a text card", () => {
  it("short lists are shown whole", () => {
    const r = fitChecklist([item("A"), item("B")], 2);
    expect(lines(r)).toEqual([1, 1]);
    expect(r.more).toBe(0);
  });

  it('long lists stop in time for "+N more"', () => {
    const six = ["A", "B", "C", "D", "E", "F"].map(item);
    const r = fitChecklist(six, 9);
    expect(lines(r)).toEqual([1, 1, 1, 1]);
    expect(r.more).toBe(5);
    expect(used(r)).toBe(CARD_CHECKLIST_LINES);
    // Exactly the budget: no "+N more" line needed.
    expect(fitChecklist(six.slice(0, 5), 5).more).toBe(0);
  });

  it("multiline items take their lines, cut to what is left", () => {
    const r = fitChecklist(
      [
        item("Milk\nsemi\n2 bottles\nbrand"),
        item("Bread\nwhole"),
        item("Eggs"),
      ],
      8,
    );
    expect(lines(r)).toEqual([3, 1]);
    expect(r.more).toBe(6);
    expect(used(r)).toBeLessThanOrEqual(CARD_CHECKLIST_LINES);
  });
});
