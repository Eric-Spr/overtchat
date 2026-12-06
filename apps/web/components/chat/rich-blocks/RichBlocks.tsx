"use client";

import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { CodeBlock, type CustomRendererProps } from "streamdown";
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
  type CompareRaw,
  type StatsRaw,
  type StepsRaw,
  type ThresholdRaw,
  type VerdictRaw,
} from "@/lib/rich-blocks/schema";
import { cn } from "@/lib/utils";

/**
 * Shared by every block: while the fence is still streaming, render the
 * best-effort raw parse (views below already tolerate missing fields) rather
 * than failing validation on fields the model has not written yet. Once the
 * fence is complete, a schema that still does not validate falls back to the
 * block's own raw text — never a broken-looking card.
 */
function RichBlockFallback({ code, language }: { code: string; language: string }) {
  return (
    <div className="overflow-hidden rounded-xl border">
      <CodeBlock code={code} language={language} isIncomplete={false} className="my-0 border-0" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// verdict

function VerdictView({ title, tag, body }: VerdictRaw) {
  return (
    <div className="rounded-xl border border-l-2 border-l-ring bg-card p-4">
      <div className="flex items-center gap-2.5">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-ring">
          <Check className="size-3.5" />
        </span>
        {title && <span className="text-base font-semibold tracking-tight">{title}</span>}
      </div>
      {body && <p className="mt-2 text-sm leading-relaxed text-foreground/90">{body}</p>}
      {tag.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {tag.map((label) => (
            <span
              key={label}
              className="rounded-full border px-2.5 py-1 text-xs font-medium text-muted-foreground"
            >
              {label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function VerdictBlock({ code, isIncomplete }: CustomRendererProps) {
  const raw = parseVerdictRaw(code);
  if (isIncomplete) return <VerdictView {...raw} />;
  const parsed = VerdictBlockSchema.safeParse(raw);
  if (!parsed.success) return <RichBlockFallback code={code} language="verdict" />;
  return <VerdictView {...parsed.data} />;
}

// ---------------------------------------------------------------------------
// stats

function StatsView({ items, text }: StatsRaw) {
  return (
    <div className={cn("grid gap-2.5", items.length > 2 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2")}>
      {items.map((item, index) => (
        <div key={index} className="rounded-xl border bg-card p-3">
          <div
            className={cn(
              "text-xl font-bold tracking-tight tabular-nums",
              item.tone === "good" ? "text-ring" : "text-foreground",
            )}
          >
            {item.value}
          </div>
          <div className="mt-0.5 text-xs leading-snug text-muted-foreground">{item.label}</div>
        </div>
      ))}
      {text && <span className="sr-only">{text}</span>}
    </div>
  );
}

export function StatsBlock({ code, isIncomplete }: CustomRendererProps) {
  const raw = parseStatsRaw(code);
  if (isIncomplete) return <StatsView {...raw} />;
  const parsed = StatsBlockSchema.safeParse(raw);
  if (!parsed.success) return <RichBlockFallback code={code} language="stats" />;
  return <StatsView {...parsed.data} />;
}

// ---------------------------------------------------------------------------
// compare

function numericValue(value: string): number {
  const cleaned = value.replace(/[^0-9,.-]/g, "").replace(",", ".");
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function CompareView({ unit, groups, text }: CompareRaw) {
  return (
    <div className="rounded-xl border bg-card px-4">
      {groups.map((group, groupIndex) => {
        const max = Math.max(1, ...group.rows.map((row) => numericValue(row.value)));
        return (
          <div key={groupIndex} className={cn("py-3", groupIndex > 0 && "border-t")}>
            {group.label && <div className="mb-2 text-sm font-semibold">{group.label}</div>}
            {group.rows.map((row, rowIndex) => (
              <div
                key={rowIndex}
                className="mt-1.5 grid grid-cols-[22px_1fr_auto] items-center gap-2.5 text-sm first:mt-0"
              >
                <span
                  className={cn("font-semibold", row.win ? "text-foreground" : "text-muted-foreground")}
                >
                  {row.name}
                </span>
                <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      row.win ? "bg-ring" : "bg-muted-foreground/40",
                    )}
                    style={{ width: `${(numericValue(row.value) / max) * 100}%` }}
                  />
                </span>
                <span
                  className={cn(
                    "min-w-[72px] text-right tabular-nums",
                    row.win ? "font-semibold text-foreground" : "text-muted-foreground",
                  )}
                >
                  {row.value} {unit}
                </span>
              </div>
            ))}
          </div>
        );
      })}
      {text && <span className="sr-only">{text}</span>}
    </div>
  );
}

export function CompareBlock({ code, isIncomplete }: CustomRendererProps) {
  const raw = parseCompareRaw(code);
  if (isIncomplete) return <CompareView {...raw} />;
  const parsed = CompareBlockSchema.safeParse(raw);
  if (!parsed.success) return <RichBlockFallback code={code} language="compare" />;
  return <CompareView {...parsed.data} />;
}

// ---------------------------------------------------------------------------
// threshold

function ThresholdView({ min, max, unit, at, below, above, marks, text }: ThresholdRaw) {
  const span = max - min || 1;
  const toPercent = (value: number) => ((value - min) / span) * 100;
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="relative mx-1 mt-9 mb-7 h-1.5 rounded-full bg-muted">
        {Number.isFinite(at) && (
          <span
            className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-[3px] ring-[color-mix(in_oklch,var(--context-warning)_25%,transparent)]"
            style={{ left: `${toPercent(at)}%`, background: "var(--context-warning)" }}
          />
        )}
        {marks.map((mark, index) => (
          <span
            key={index}
            className="absolute bottom-full -translate-x-1/2 text-center text-xs whitespace-nowrap text-muted-foreground"
            style={{ left: `${toPercent(mark.value)}%` }}
          >
            <b className="block text-xs text-foreground">
              {mark.value} {unit}
            </b>
            {mark.label}
            <span className="mx-auto mt-0.5 block h-2.5 w-px bg-border" />
          </span>
        ))}
      </div>
      {(below || above) && (
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>◀ {below}</span>
          <span>{above} ▶</span>
        </div>
      )}
      {text && <span className="sr-only">{text}</span>}
    </div>
  );
}

export function ThresholdBlock({ code, isIncomplete }: CustomRendererProps) {
  const raw = parseThresholdRaw(code);
  if (isIncomplete) return <ThresholdView {...raw} />;
  const parsed = ThresholdBlockSchema.safeParse(raw);
  if (!parsed.success) return <RichBlockFallback code={code} language="threshold" />;
  return <ThresholdView {...parsed.data} />;
}

// ---------------------------------------------------------------------------
// steps

function StepsView({ visible, items, text }: StepsRaw) {
  const { t } = useTranslation();
  const safeVisible = Number.isFinite(visible) ? Math.max(0, visible) : items.length;
  const shown = items.slice(0, safeVisible);
  const collapsed = items.slice(safeVisible);
  return (
    <div>
      <ol className="m-0 list-none p-0">
        {shown.map((item, index) => (
          <li key={index} className="relative pb-4 pl-11 last:pb-0">
            <span className="absolute top-0 left-0 flex size-7 items-center justify-center rounded-full border border-ring/40 bg-ring/10 text-xs font-bold text-ring">
              {index + 1}
            </span>
            {index < shown.length - 1 && (
              <span className="absolute top-7 bottom-1 left-[13.5px] w-px bg-border" />
            )}
            <div className="text-sm font-semibold">{item.title}</div>
            {item.description && (
              <div className="mt-0.5 text-sm text-muted-foreground">{item.description}</div>
            )}
          </li>
        ))}
      </ol>
      {collapsed.length > 0 && (
        <details className="mt-1 ml-11">
          <summary className="cursor-pointer text-sm font-semibold text-ring">
            {t("chat.richBlocks.moreSteps", { count: collapsed.length })}
          </summary>
          <ul className="mt-2.5 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {collapsed.map((item, index) => (
              <li key={index}>{item.title}</li>
            ))}
          </ul>
        </details>
      )}
      {text && <span className="sr-only">{text}</span>}
    </div>
  );
}

export function StepsBlock({ code, isIncomplete }: CustomRendererProps) {
  const raw = parseStepsRaw(code);
  if (isIncomplete) return <StepsView {...raw} />;
  const parsed = StepsBlockSchema.safeParse(raw);
  if (!parsed.success) return <RichBlockFallback code={code} language="steps" />;
  return <StepsView {...parsed.data} />;
}
