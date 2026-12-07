import { z } from "zod";
import {
  isRichBlockLanguage,
  parseCompareRaw,
  parseStatsRaw,
  parseStepsRaw,
  parseThresholdRaw,
  parseVerdictRaw,
  RICH_BLOCK_LANGUAGES,
  type CompareRaw,
  type RichBlockLanguage,
  type StatsRaw,
  type StepsRaw,
  type ThresholdRaw,
  type VerdictRaw,
} from "@overtchat/shared";

// The line-based grammar lives in `@overtchat/shared/rich-blocks`, where the
// mobile client reads the same raw fields. This module owns the final `zod`
// validation that decides whether the web renderer shows the real component
// or falls back to the block's raw text — see
// `apps/web/components/chat/rich-blocks/RichBlocks.tsx`. `text` is the block's
// accessible summary; when a model leaves it out the visible card still draws.

export {
  isRichBlockLanguage,
  parseCompareRaw,
  parseStatsRaw,
  parseStepsRaw,
  parseThresholdRaw,
  parseVerdictRaw,
  RICH_BLOCK_LANGUAGES,
};

export type {
  CompareRaw,
  RichBlockLanguage,
  StatsRaw,
  StepsRaw,
  ThresholdRaw,
  VerdictRaw,
};

// ---------------------------------------------------------------------------
// verdict

export const VerdictBlockSchema = z.object({
  title: z.string().trim().min(1),
  tag: z.array(z.string().trim().min(1)).max(3),
  body: z.string().trim().min(1),
});
export type VerdictBlock = z.infer<typeof VerdictBlockSchema>;

// ---------------------------------------------------------------------------
// stats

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
    text: z.string().trim().min(1).nullable(),
  })
  .refine((data) => data.items.filter((item) => item.tone === "good").length <= 1, {
    message: "at most one good stat",
  });
export type StatsBlock = z.infer<typeof StatsBlockSchema>;

// ---------------------------------------------------------------------------
// compare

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
  text: z.string().trim().min(1).nullable(),
});
export type CompareBlock = z.infer<typeof CompareBlockSchema>;

// ---------------------------------------------------------------------------
// threshold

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
    text: z.string().trim().min(1).nullable(),
  })
  .refine((data) => data.min < data.max, { message: "min must be below max" })
  .refine((data) => data.at >= data.min && data.at <= data.max, {
    message: "at must be within min/max",
  });
export type ThresholdBlock = z.infer<typeof ThresholdBlockSchema>;

// ---------------------------------------------------------------------------
// steps

export const StepsBlockSchema = z.object({
  visible: z.number().int().min(1),
  items: z
    .array(z.object({ title: z.string().trim().min(1), description: z.string().trim().nullable() }))
    .min(1),
  text: z.string().trim().min(1).nullable(),
});
export type StepsBlock = z.infer<typeof StepsBlockSchema>;
