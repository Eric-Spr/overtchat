import { describe, expect, it } from "vitest";
import { calloutBlocks, calloutKind } from "./markdown-callouts";

describe("calloutBlocks", () => {
  it("rewrites an alert quote as a fenced block named for its kind", () => {
    expect(calloutBlocks("> [!WARNING]\n> Nicht bestellen.\n> Zweite Zeile.")).toBe(
      "```callout-warning\nNicht bestellen.\nZweite Zeile.\n```",
    );
  });

  it("knows all five kinds in any case", () => {
    for (const kind of ["NOTE", "tip", "Important", "WARNING", "caution"]) {
      expect(calloutBlocks(`> [!${kind}]\n> x`)).toBe("```callout-" + kind.toLowerCase() + "\nx\n```");
    }
  });

  it("keeps text that follows the marker on the same line", () => {
    expect(calloutBlocks("> [!NOTE] Vorkasse spart 5 %.\n> Mehr dazu unten.")).toBe(
      "```callout-note\nVorkasse spart 5 %.\nMehr dazu unten.\n```",
    );
  });

  it("keeps Markdown, lists and blank quote lines in the body", () => {
    expect(calloutBlocks("> [!TIP]\n> **Wichtig:**\n>\n> - eins\n> - zwei")).toBe(
      "```callout-tip\n**Wichtig:**\n\n- eins\n- zwei\n```",
    );
  });

  it("separates the block from the text around it and stops at the first non-quote line", () => {
    expect(calloutBlocks("- Liste\n> [!TIP]\n> Tipp\nDanach geht es weiter.")).toBe(
      "- Liste\n\n```callout-tip\nTipp\n```\n\nDanach geht es weiter.",
    );
  });

  it("uses a longer fence when the body holds one", () => {
    const result = calloutBlocks("> [!NOTE]\n> ```js\n> a()\n> ```");
    expect(result).toBe("````callout-note\n```js\na()\n```\n````");
  });

  it("leaves an unknown marker, a plain quote and a marker inside a quote alone", () => {
    for (const text of ["> [!INFO]\n> x", "> Ein Zitat\n> [!WARNING]", "> a\n>\n> [!NOTE]", "Text [!NOTE] im Satz"]) {
      expect(calloutBlocks(text)).toBe(text);
    }
  });

  it("leaves a marker inside a code fence alone", () => {
    const fenced = "```md\n> [!WARNING]\n> x\n```\n\n~~~\n> [!TIP]\n~~~";
    expect(calloutBlocks(fenced)).toBe(fenced);
  });

  it("changes nothing without a marker", () => {
    const plain = "Nur [Text](https://a.b) und > kein Zitat";
    expect(calloutBlocks(plain)).toBe(plain);
  });
});

describe("calloutKind", () => {
  it("reads the kind from a fence language and nothing else", () => {
    expect(calloutKind("callout-warning")).toBe("warning");
    expect(calloutKind(" Callout-Tip ")).toBe("tip");
    for (const language of ["", "ts", "callout", "callout-info", "callouts-note"]) {
      expect(calloutKind(language)).toBeNull();
    }
  });
});
