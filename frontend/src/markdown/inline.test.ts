import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InlineMarkdown } from "./Markdown";
import { escapeBlockStarts } from "./inline";

const html = (text: string) =>
  renderToStaticMarkup(createElement(InlineMarkdown, { text }));
const lines = (text: string) =>
  html(text)
    .split(/<br\/>/)
    .map((l) => l.trim());

describe("NOTE-4: every line of a checklist item stays a line when it is read", () => {
  it("plain lines", () => {
    expect(lines("Milk\nsemi-skimmed\n2 bottles")).toEqual([
      "Milk",
      "semi-skimmed",
      "2 bottles",
    ]);
  });

  it("lines that look like bullets, numbered lists, headings, quotes and rules", () => {
    expect(lines("Dough\n- 200 g flour\n+ salt\n* 2 eggs")).toEqual([
      "Dough",
      "- 200 g flour",
      "+ salt",
      "* 2 eggs",
    ]);
    expect(lines("Steps\n1. mix\n2) bake")).toEqual([
      "Steps",
      "1. mix",
      "2) bake",
    ]);
    expect(
      lines("Title\n# not a heading\n&gt; quote".replace("&gt;", ">")),
    ).toEqual(["Title", "# not a heading", "&gt; quote"]);
    expect(lines("Underlined\n---\nend")).toEqual(["Underlined", "---", "end"]);
    expect(lines("Equals\n===")).toEqual(["Equals", "==="]);
    expect(lines("Fence\n```\nend")).toEqual(["Fence", "```", "end"]);
  });

  it("inline Markdown still works", () => {
    expect(html("**Milk**\n*semi* skimmed")).toBe(
      "<strong>Milk</strong><br/>\n<em>semi</em> skimmed",
    );
    expect(escapeBlockStarts("*bold* and #tag\n12.5 kg")).toBe(
      "*bold* and #tag\n12.5 kg",
    );
  });
});
