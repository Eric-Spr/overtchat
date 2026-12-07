import { describe, expect, it } from "vitest";
import {
  CompareBlockSchema,
  StatsBlockSchema,
  StepsBlockSchema,
  ThresholdBlockSchema,
  VerdictBlockSchema,
  parseCompareRaw,
  parseStatsRaw,
  parseStepsRaw,
  parseThresholdRaw,
  parseVerdictRaw,
} from "./schema";

describe("verdict", () => {
  it("parses title, tags and body", () => {
    const raw = parseVerdictRaw(
      [
        "title: Nimm Gerät B",
        "tag: −58,77 € bei 35 ct",
        "tag: Kipppunkt 19 ct/kWh",
        "---",
        "Bei deinem heutigen Tarif sparst du in drei Jahren knapp 59 €.",
      ].join("\n"),
    );
    expect(VerdictBlockSchema.safeParse(raw)).toMatchObject({
      success: true,
      data: {
        title: "Nimm Gerät B",
        tag: ["−58,77 € bei 35 ct", "Kipppunkt 19 ct/kWh"],
        body: "Bei deinem heutigen Tarif sparst du in drei Jahren knapp 59 €.",
      },
    });
  });

  it("fails closed before the model has written the separator", () => {
    const raw = parseVerdictRaw("title: Nimm Gerät B");
    expect(raw).toEqual({ title: "Nimm Gerät B", tag: [], body: "" });
    expect(VerdictBlockSchema.safeParse(raw).success).toBe(false);
  });

  it("caps tags at three and keeps a fourth from validating", () => {
    const raw = parseVerdictRaw(
      ["title: x", "tag: a", "tag: b", "tag: c", "tag: d", "---", "body"].join("\n"),
    );
    expect(raw.tag).toHaveLength(4);
    expect(VerdictBlockSchema.safeParse(raw).success).toBe(false);
  });
});

describe("stats", () => {
  it("parses 2-4 figures and the trailing text", () => {
    const raw = parseStatsRaw(
      [
        "58,77 € | gespart mit B in 3 Jahren bei 35 ct/kWh | good",
        "19,0 ct | Kipppunkt – darunter gewinnt A",
        "text: Mit B sparst du in drei Jahren 58,77 €.",
        "  Der Kipppunkt liegt bei 19,0 ct/kWh.",
      ].join("\n"),
    );
    const parsed = StatsBlockSchema.safeParse(raw);
    expect(parsed).toMatchObject({
      success: true,
      data: {
        items: [
          { value: "58,77 €", label: "gespart mit B in 3 Jahren bei 35 ct/kWh", tone: "good" },
          { value: "19,0 ct", label: "Kipppunkt – darunter gewinnt A", tone: null },
        ],
        text: "Mit B sparst du in drei Jahren 58,77 €. Der Kipppunkt liegt bei 19,0 ct/kWh.",
      },
    });
  });

  it("rejects more than one good tone", () => {
    const raw = parseStatsRaw(
      ["1 | a | good", "2 | b | good", "text: x"].join("\n"),
    );
    expect(StatsBlockSchema.safeParse(raw).success).toBe(false);
  });

  it("rejects fewer than two items", () => {
    const raw = parseStatsRaw(["1 | a", "text: x"].join("\n"));
    expect(StatsBlockSchema.safeParse(raw).success).toBe(false);
  });

  it("ignores a line without a label instead of throwing", () => {
    const raw = parseStatsRaw(["not a stat line", "1 | a", "2 | b", "text: x"].join("\n"));
    expect(raw.items).toHaveLength(2);
  });
});

describe("compare", () => {
  const sample = [
    "unit: €",
    "lower: better",
    "## Bei 35 ct/kWh · heute",
    "A: 400,75",
    "B: 341,98 | win",
    "## Bei 18 ct/kWh · möglich",
    "A: 293,53 | win",
    "B: 297,30",
    "text: Bei 35 Cent gewinnt B.",
  ].join("\n");

  it("parses header, groups and the one winner per group", () => {
    const raw = parseCompareRaw(sample);
    expect(raw.unit).toBe("€");
    expect(raw.lowerIsBetter).toBe(true);
    expect(raw.groups).toHaveLength(2);
    expect(raw.groups[0].rows).toEqual([
      { name: "A", value: "400,75", win: false },
      { name: "B", value: "341,98", win: true },
    ]);
    expect(CompareBlockSchema.safeParse(raw).success).toBe(true);
  });

  it("renders without the accessible summary", () => {
    const raw = parseCompareRaw(
      ["unit: €", "## A", "X: 1", "Y: 2 | win"].join("\n"),
    );
    expect(CompareBlockSchema.safeParse(raw).success).toBe(true);
  });

  it("accepts higher: better as the other direction", () => {
    const raw = parseCompareRaw(
      ["unit: Punkte", "higher: better", "## A", "X: 1", "Y: 2 | win", "text: t"].join("\n"),
    );
    expect(raw.lowerIsBetter).toBe(false);
  });

  it("rejects a group with two winners", () => {
    const raw = parseCompareRaw(
      ["unit: €", "## A", "X: 1 | win", "Y: 2 | win", "text: t"].join("\n"),
    );
    expect(CompareBlockSchema.safeParse(raw).success).toBe(false);
  });

  it("drops a row that arrives before any group header", () => {
    const raw = parseCompareRaw(["unit: €", "Orphan: 1", "## A", "X: 1", "Y: 2", "text: t"].join("\n"));
    expect(raw.groups).toHaveLength(1);
  });
});

describe("threshold", () => {
  it("parses the scale and its marks", () => {
    const raw = parseThresholdRaw(
      [
        "min: 10",
        "max: 40",
        "unit: ct/kWh",
        "at: 19",
        "below: A günstiger",
        "above: B günstiger",
        "mark: 18 | möglich",
        "mark: 35 | heute",
        "text: Der Kipppunkt liegt bei 19 ct/kWh.",
      ].join("\n"),
    );
    expect(ThresholdBlockSchema.safeParse(raw)).toMatchObject({
      success: true,
      data: { min: 10, max: 40, at: 19, marks: [{ value: 18, label: "möglich" }, { value: 35, label: "heute" }] },
    });
  });

  it("rejects at outside the min/max range", () => {
    const raw = parseThresholdRaw(
      ["min: 10", "max: 40", "unit: ct", "at: 50", "below: a", "above: b", "text: t"].join("\n"),
    );
    expect(ThresholdBlockSchema.safeParse(raw).success).toBe(false);
  });

  it("fails closed on a non-numeric field instead of throwing", () => {
    const raw = parseThresholdRaw(
      ["min: zehn", "max: 40", "unit: ct", "at: 19", "below: a", "above: b", "text: t"].join("\n"),
    );
    expect(Number.isNaN(raw.min)).toBe(true);
    expect(ThresholdBlockSchema.safeParse(raw).success).toBe(false);
  });
});

describe("steps", () => {
  it("parses numbered items, their descriptions and the trailing text", () => {
    const raw = parseStepsRaw(
      [
        "visible: 2",
        "1. Verbrauch messen",
        "   Datenblätter zeigen nackten Idle.",
        "2. Tarif klären",
        "3. Lastprofil einbeziehen",
        "text: Drei Punkte vor dem Kauf.",
      ].join("\n"),
    );
    expect(raw.visible).toBe(2);
    expect(raw.items).toEqual([
      { title: "Verbrauch messen", description: "Datenblätter zeigen nackten Idle." },
      { title: "Tarif klären", description: null },
      { title: "Lastprofil einbeziehen", description: null },
    ]);
    expect(StepsBlockSchema.safeParse(raw).success).toBe(true);
  });

  it("fails closed when visible is missing", () => {
    const raw = parseStepsRaw(["1. Step one", "text: t"].join("\n"));
    expect(Number.isNaN(raw.visible)).toBe(true);
    expect(StepsBlockSchema.safeParse(raw).success).toBe(false);
  });
});
