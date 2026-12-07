import {
  isRichBlockLanguage,
  parseCompareRaw,
  parseStatsRaw,
  parseStepsRaw,
  parseThresholdRaw,
  parseVerdictRaw,
  type CompareRaw,
  type StatsRaw,
  type StepsRaw,
  type ThresholdRaw,
  type VerdictRaw,
} from "@overtchat/shared";

/**
 * A parsed Rich Block the native client can draw. The web client validates the
 * same raw fields with zod; mobile keeps the shared grammar and applies the
 * same minimums here so an invalid final block falls back to its code block.
 */
export type RichBlockData =
  | { language: "verdict"; data: VerdictRaw }
  | { language: "stats"; data: StatsRaw }
  | { language: "compare"; data: CompareRaw }
  | { language: "threshold"; data: ThresholdRaw }
  | { language: "steps"; data: StepsRaw };

function filled(value: string | null | undefined): boolean {
  return Boolean(value?.trim());
}

function hasVerdict(raw: VerdictRaw): boolean {
  return filled(raw.title) || raw.tag.some(filled) || filled(raw.body);
}

function hasStats(raw: StatsRaw): boolean {
  return raw.items.length > 0 || filled(raw.text);
}

function hasCompare(raw: CompareRaw): boolean {
  return filled(raw.unit) || raw.groups.length > 0 || filled(raw.text);
}

function hasThreshold(raw: ThresholdRaw): boolean {
  return (
    Number.isFinite(raw.min) ||
    Number.isFinite(raw.max) ||
    Number.isFinite(raw.at) ||
    raw.marks.length > 0 ||
    filled(raw.unit) ||
    filled(raw.below) ||
    filled(raw.above) ||
    filled(raw.text)
  );
}

function hasSteps(raw: StepsRaw): boolean {
  return raw.items.length > 0 || filled(raw.text);
}

function validVerdict(raw: VerdictRaw): boolean {
  return (
    filled(raw.title) &&
    raw.tag.length <= 3 &&
    raw.tag.every(filled) &&
    filled(raw.body)
  );
}

// `text` is the accessible summary. A block that leaves it out still draws:
// the visible rows already carry the content, and only the screen-reader copy
// is missing.
function validStats(raw: StatsRaw): boolean {
  return (
    raw.items.length >= 2 &&
    raw.items.length <= 4 &&
    raw.items.every((item) => filled(item.value) && filled(item.label)) &&
    raw.items.filter((item) => item.tone === "good").length <= 1
  );
}

function validCompare(raw: CompareRaw): boolean {
  return (
    filled(raw.unit) &&
    raw.groups.length >= 1 &&
    raw.groups.every(
      (group) =>
        filled(group.label) &&
        group.rows.length >= 2 &&
        group.rows.every((row) => filled(row.name) && filled(row.value)) &&
        group.rows.filter((row) => row.win).length <= 1,
    )
  );
}

function validThreshold(raw: ThresholdRaw): boolean {
  return (
    Number.isFinite(raw.min) &&
    Number.isFinite(raw.max) &&
    Number.isFinite(raw.at) &&
    raw.min < raw.max &&
    raw.at >= raw.min &&
    raw.at <= raw.max &&
    filled(raw.unit) &&
    filled(raw.below) &&
    filled(raw.above) &&
    raw.marks.length <= 4 &&
    raw.marks.every((mark) => Number.isFinite(mark.value) && filled(mark.label))
  );
}

function validSteps(raw: StepsRaw): boolean {
  return (
    Number.isInteger(raw.visible) &&
    raw.visible >= 1 &&
    raw.items.length >= 1 &&
    raw.items.every((item) => filled(item.title))
  );
}

/**
 * Reads a fenced block into drawable data. While the fence is still open a
 * partial parse is shown as it grows, exactly like the web renderer. Once the
 * fence closes, an invalid block returns null so the caller keeps the native
 * code block instead of drawing a broken card.
 */
export function readRichBlock(
  language: string,
  code: string,
  isComplete: boolean,
): RichBlockData | null {
  const lang = language.trim().toLowerCase();
  if (!isRichBlockLanguage(lang)) return null;
  switch (lang) {
    case "verdict": {
      const data = parseVerdictRaw(code);
      if (!isComplete) return hasVerdict(data) ? { language: lang, data } : null;
      return validVerdict(data) ? { language: lang, data } : null;
    }
    case "stats": {
      const data = parseStatsRaw(code);
      if (!isComplete) return hasStats(data) ? { language: lang, data } : null;
      return validStats(data) ? { language: lang, data } : null;
    }
    case "compare": {
      const data = parseCompareRaw(code);
      if (!isComplete) return hasCompare(data) ? { language: lang, data } : null;
      return validCompare(data) ? { language: lang, data } : null;
    }
    case "threshold": {
      const data = parseThresholdRaw(code);
      if (!isComplete) return hasThreshold(data) ? { language: lang, data } : null;
      return validThreshold(data) ? { language: lang, data } : null;
    }
    case "steps": {
      const data = parseStepsRaw(code);
      if (!isComplete) return hasSteps(data) ? { language: lang, data } : null;
      return validSteps(data) ? { language: lang, data } : null;
    }
  }
}
