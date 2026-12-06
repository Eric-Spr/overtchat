import { z } from "zod";

// Rich Blocks are a small, line-based grammar for five fenced-code
// languages (`verdict`, `stats`, `compare`, `threshold`, `steps`), parsed in
// the Streamdown renderer that owns each language — see
// `apps/web/lib/chat/markdown.ts`. The raw parsers below never throw: a
// missing or malformed line is simply absent from the result, so the same
// function serves both a mid-stream best-effort render and the final
// `zod` validation that decides whether to show the real component or fall
// back to the block's raw text (`apps/web/components/chat/rich-blocks/RichBlocks.tsx`).

const FIELD_LINE = /^([a-zA-Z]+):\s*(.*)$/;

function splitLines(code: string): string[] {
  return code.replace(/\r\n/g, "\n").split("\n");
}

/** `key: value` lines only — no continuation, no body. Unknown keys are kept. */
function collectSimpleFields(lines: string[]): Map<string, string[]> {
  const fields = new Map<string, string[]>();
  for (const line of lines) {
    const match = FIELD_LINE.exec(line);
    if (!match) continue;
    const [, key, value] = match;
    const list = fields.get(key) ?? [];
    list.push(value.trim());
    fields.set(key, list);
  }
  return fields;
}

/**
 * Peels a trailing `text:` field (with indented continuation lines, joined
 * on whitespace) off the end of a block, per the spec's accessible-text
 * convention. Returns the lines before it and the joined text, if any.
 */
function splitTrailingText(lines: string[]): { body: string[]; text: string | null } {
  const index = lines.findIndex((line) => /^text:\s*/i.test(line));
  if (index === -1) return { body: lines, text: null };
  const value = lines[index].replace(/^text:\s*/i, "").trim();
  const continuation = lines
    .slice(index + 1)
    .map((line) => line.trim())
    .filter(Boolean);
  const text = [value, ...continuation].filter(Boolean).join(" ").trim();
  return { body: lines.slice(0, index), text: text || null };
}

function toNumber(value: string | undefined): number {
  return value === undefined ? Number.NaN : Number(value);
}

// ---------------------------------------------------------------------------
// verdict

export interface VerdictRaw {
  title: string;
  tag: string[];
  body: string;
}

export function parseVerdictRaw(code: string): VerdictRaw {
  const lines = splitLines(code);
  const separator = lines.findIndex((line) => line.trim() === "---");
  const fieldLines = separator === -1 ? lines : lines.slice(0, separator);
  const fields = collectSimpleFields(fieldLines);
  const body = separator === -1 ? "" : lines.slice(separator + 1).join("\n").trim();
  return { title: fields.get("title")?.[0] ?? "", tag: fields.get("tag") ?? [], body };
}

export const VerdictBlockSchema = z.object({
  title: z.string().trim().min(1),
  tag: z.array(z.string().trim().min(1)).max(3),
  body: z.string().trim().min(1),
});
export type VerdictBlock = z.infer<typeof VerdictBlockSchema>;

// ---------------------------------------------------------------------------
// stats

export interface StatsItemRaw {
  value: string;
  label: string;
  tone: "good" | null;
}
export interface StatsRaw {
  items: StatsItemRaw[];
  text: string | null;
}

export function parseStatsRaw(code: string): StatsRaw {
  const { body, text } = splitTrailingText(splitLines(code));
  const items: StatsItemRaw[] = [];
  for (const line of body) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split("|").map((part) => part.trim());
    if (parts.length < 2 || !parts[0] || !parts[1]) continue;
    items.push({ value: parts[0], label: parts[1], tone: parts[2] === "good" ? "good" : null });
  }
  return { items, text };
}

export const StatsBlockSchema = z
  .object({
    items: z
      .array(
        z.object({
          value: z.string().trim().min(1),
          label: z.string().trim().min(1),
          tone: z.enum(["good"]).nullable(),
        }),
      )
      .min(2)
      .max(4),
    text: z.string().trim().min(1),
  })
  .refine((data) => data.items.filter((item) => item.tone === "good").length <= 1, {
    message: "at most one good stat",
  });
export type StatsBlock = z.infer<typeof StatsBlockSchema>;

// ---------------------------------------------------------------------------
// compare

export interface CompareRowRaw {
  name: string;
  value: string;
  win: boolean;
}
export interface CompareGroupRaw {
  label: string;
  rows: CompareRowRaw[];
}
export interface CompareRaw {
  unit: string;
  lowerIsBetter: boolean | null;
  groups: CompareGroupRaw[];
  text: string | null;
}

const COMPARE_ROW = /^([^:]+):\s*([^|]+?)\s*(\|\s*win)?$/;

export function parseCompareRaw(code: string): CompareRaw {
  const { body, text } = splitTrailingText(splitLines(code));
  const headerEnd = body.findIndex((line) => line.trim().startsWith("## "));
  const headerLines = headerEnd === -1 ? body : body.slice(0, headerEnd);
  const header = collectSimpleFields(headerLines);
  const groups: CompareGroupRaw[] = [];
  for (const line of headerEnd === -1 ? [] : body.slice(headerEnd)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("## ")) {
      groups.push({ label: trimmed.slice(3).trim(), rows: [] });
      continue;
    }
    const match = COMPARE_ROW.exec(trimmed);
    if (!match || groups.length === 0) continue;
    const [, name, value, winFlag] = match;
    groups.at(-1)!.rows.push({ name: name.trim(), value: value.trim(), win: Boolean(winFlag) });
  }
  const lowerIsBetter =
    header.get("lower")?.[0] === "better" ? true : header.get("higher")?.[0] === "better" ? false : null;
  return { unit: header.get("unit")?.[0] ?? "", lowerIsBetter, groups, text };
}

const CompareGroupSchema = z
  .object({
    label: z.string().trim().min(1),
    rows: z
      .array(
        z.object({
          name: z.string().trim().min(1),
          value: z.string().trim().min(1),
          win: z.boolean(),
        }),
      )
      .min(2),
  })
  .refine((group) => group.rows.filter((row) => row.win).length <= 1, {
    message: "at most one winner per scenario",
  });

export const CompareBlockSchema = z.object({
  unit: z.string().trim().min(1),
  lowerIsBetter: z.boolean().nullable(),
  groups: z.array(CompareGroupSchema).min(1),
  text: z.string().trim().min(1),
});
export type CompareBlock = z.infer<typeof CompareBlockSchema>;

// ---------------------------------------------------------------------------
// threshold

export interface ThresholdMarkRaw {
  value: number;
  label: string;
}
export interface ThresholdRaw {
  min: number;
  max: number;
  unit: string;
  at: number;
  below: string;
  above: string;
  marks: ThresholdMarkRaw[];
  text: string | null;
}

export function parseThresholdRaw(code: string): ThresholdRaw {
  const { body, text } = splitTrailingText(splitLines(code));
  const fields = collectSimpleFields(body);
  const marks = (fields.get("mark") ?? []).map((raw): ThresholdMarkRaw => {
    const [value, label] = raw.split("|").map((part) => part.trim());
    return { value: toNumber(value), label: label ?? "" };
  });
  return {
    min: toNumber(fields.get("min")?.[0]),
    max: toNumber(fields.get("max")?.[0]),
    unit: fields.get("unit")?.[0] ?? "",
    at: toNumber(fields.get("at")?.[0]),
    below: fields.get("below")?.[0] ?? "",
    above: fields.get("above")?.[0] ?? "",
    marks,
    text,
  };
}

export const ThresholdBlockSchema = z
  .object({
    min: z.number(),
    max: z.number(),
    unit: z.string().trim().min(1),
    at: z.number(),
    below: z.string().trim().min(1),
    above: z.string().trim().min(1),
    marks: z
      .array(z.object({ value: z.number(), label: z.string().trim().min(1) }))
      .max(4),
    text: z.string().trim().min(1),
  })
  .refine((data) => data.min < data.max, { message: "min must be below max" })
  .refine((data) => data.at >= data.min && data.at <= data.max, {
    message: "at must be within min/max",
  });
export type ThresholdBlock = z.infer<typeof ThresholdBlockSchema>;

// ---------------------------------------------------------------------------
// steps

export interface StepItemRaw {
  title: string;
  description: string | null;
}
export interface StepsRaw {
  visible: number;
  items: StepItemRaw[];
  text: string | null;
}

const STEP_ITEM_LINE = /^\d+\.\s+(.*)$/;

export function parseStepsRaw(code: string): StepsRaw {
  const { body, text } = splitTrailingText(splitLines(code));
  const visibleLine = body.find((line) => /^visible:\s*/i.test(line));
  const visible = visibleLine
    ? toNumber(visibleLine.replace(/^visible:\s*/i, "").trim())
    : Number.NaN;
  const items: StepItemRaw[] = [];
  for (const line of body) {
    if (/^visible:\s*/i.test(line)) continue;
    const match = STEP_ITEM_LINE.exec(line);
    if (match) {
      items.push({ title: match[1].trim(), description: null });
      continue;
    }
    const trimmed = line.trim();
    const last = items.at(-1);
    if (last && trimmed) {
      last.description = last.description ? `${last.description} ${trimmed}` : trimmed;
    }
  }
  return { visible, items, text };
}

export const StepsBlockSchema = z.object({
  visible: z.number().int().min(1),
  items: z
    .array(z.object({ title: z.string().trim().min(1), description: z.string().trim().nullable() }))
    .min(1),
  text: z.string().trim().min(1),
});
export type StepsBlock = z.infer<typeof StepsBlockSchema>;

// ---------------------------------------------------------------------------
// dispatcher

export const RICH_BLOCK_LANGUAGES = [
  "verdict",
  "stats",
  "compare",
  "threshold",
  "steps",
] as const;
export type RichBlockLanguage = (typeof RICH_BLOCK_LANGUAGES)[number];

export function isRichBlockLanguage(value: string): value is RichBlockLanguage {
  return (RICH_BLOCK_LANGUAGES as readonly string[]).includes(value);
}
