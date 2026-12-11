import { describe, expect, it } from "vitest";
import { calloutTitles } from "./markdown-callouts";

const title = (kind: string) => `T-${kind}`;

describe("calloutTitles", () => {
  it("replaces the marker line by the translated name in bold", () => {
    expect(calloutTitles("> [!WARNING]\n> Nicht bestellen.", title)).toBe(
      "> **T-warning**\n> Nicht bestellen.",
    );
  });

  it("knows all five kinds in any case", () => {
    for (const kind of ["NOTE", "tip", "Important", "WARNING", "caution"]) {
      expect(calloutTitles(`> [!${kind}]\n> x`, title)).toBe(`> **T-${kind.toLowerCase()}**\n> x`);
    }
  });

  it("keeps text that follows the marker on the same line", () => {
    expect(calloutTitles("> [!NOTE] Vorkasse spart 5 %.", title)).toBe("> **T-note:** Vorkasse spart 5 %.");
  });

  it("leaves an unknown marker, a plain quote and a marker inside a quote alone", () => {
    for (const text of ["> [!INFO]\n> x", "> Ein Zitat\n> [!WARNING]", "> a\n>\n> [!NOTE]", "Text [!NOTE] im Satz"]) {
      expect(calloutTitles(text, title)).toBe(text);
    }
  });

  it("leaves a marker inside a code fence alone", () => {
    const fenced = "```md\n> [!WARNING]\n> x\n```\n\n~~~\n> [!TIP]\n~~~";
    expect(calloutTitles(fenced, title)).toBe(fenced);
  });

  it("finds a callout after other content", () => {
    expect(calloutTitles("- Liste\n\n> [!TIP]\n> Tipp\n\n## Danach", title)).toBe(
      "- Liste\n\n> **T-tip**\n> Tipp\n\n## Danach",
    );
  });

  it("changes nothing without a marker", () => {
    const plain = "Nur [Text](https://a.b) und > kein Zitat";
    expect(calloutTitles(plain, title)).toBe(plain);
  });
});
