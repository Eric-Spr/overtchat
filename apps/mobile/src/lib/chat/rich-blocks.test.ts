import { expect, it } from "vitest";
import { readRichBlock } from "./rich-blocks";

const verdict = [
  "title: Ja, einkochen – bis zur Löffelprobe",
  "tag: 420 → ca. 300 ml",
  "---",
  "Die Packung ist auf den Ofen gerechnet: In 30 Minuten verdampft genug Wasser.",
].join("\n");

it("reads the verdict block from the screenshot", () => {
  expect(readRichBlock("verdict", verdict, true)).toMatchObject({
    language: "verdict",
    data: {
      title: "Ja, einkochen – bis zur Löffelprobe",
      tag: ["420 → ca. 300 ml"],
      body:
        "Die Packung ist auf den Ofen gerechnet: In 30 Minuten verdampft genug Wasser.",
    },
  });
});

it("keeps a final block as code when the grammar is incomplete", () => {
  expect(readRichBlock("verdict", "title: Nimm Gerät B", true)).toBeNull();
  expect(
    readRichBlock(
      "stats",
      ["58,77 € | gespart", "text: Mit B sparst du 58,77 €."].join("\n"),
      true,
    ),
  ).toBeNull();
});

it("shows a partial card while the fence is still open", () => {
  expect(readRichBlock("verdict", "title: Nimm Gerät B", false)).toMatchObject({
    language: "verdict",
    data: { title: "Nimm Gerät B" },
  });
  expect(readRichBlock("verdict", "", false)).toBeNull();
});

it("reads a final block without the accessible summary", () => {
  expect(
    readRichBlock(
      "compare",
      ["unit: €", "lower: better", "## Haushalt", "A: 120", "B: 90 | win"].join(
        "\n",
      ),
      true,
    ),
  ).toMatchObject({ language: "compare" });
});

it("reads each of the other rich blocks", () => {
  expect(
    readRichBlock(
      "stats",
      [
        "58,77 € | gespart mit B | good",
        "19,0 ct | Kipppunkt",
        "text: Mit B sparst du 58,77 €.",
      ].join("\n"),
      true,
    ),
  ).toMatchObject({ language: "stats" });

  expect(
    readRichBlock(
      "compare",
      [
        "unit: €",
        "lower: better",
        "## Haushalt",
        "A: 120",
        "B: 90 | win",
        "text: B gewinnt mit 90 € gegen 120 €.",
      ].join("\n"),
      true,
    ),
  ).toMatchObject({ language: "compare" });

  expect(
    readRichBlock(
      "threshold",
      [
        "min: 0",
        "max: 100",
        "unit: %",
        "at: 42",
        "below: zu trocken",
        "above: zu feucht",
        "mark: 42 | heute",
        "text: Der Wert liegt bei 42 %.",
      ].join("\n"),
      true,
    ),
  ).toMatchObject({ language: "threshold" });

  expect(
    readRichBlock(
      "steps",
      [
        "visible: 2",
        "1. Wasser kochen",
        "2. Nudeln garen",
        "3. Sauce binden",
        "text: Wasser kochen, Nudeln garen, Sauce binden.",
      ].join("\n"),
      true,
    ),
  ).toMatchObject({ language: "steps" });
});

it("ignores fences that are not rich blocks", () => {
  expect(readRichBlock("python", "print('hi')", true)).toBeNull();
  expect(readRichBlock("", "plain", true)).toBeNull();
});
