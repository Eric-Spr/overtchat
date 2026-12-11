/**
 * Models write an alert as a GitHub quote: `> [!WARNING]` on its own line, then
 * the body. The native Markdown view has them switched off (its alerts carry a
 * fixed English title and cannot be translated or drawn in the app's own way),
 * and a quote has only one style, so the marker would show as text.
 *
 * The quote is rewritten as a fenced block named `callout-<kind>`; the renderer
 * draws that fence as a coloured callout with a translated title and the body
 * as Markdown. A quote that is no alert is left as it is.
 */
export const CALLOUT_KINDS = ["note", "tip", "important", "warning", "caution"] as const;
export type CalloutKind = (typeof CALLOUT_KINDS)[number];

const FENCE = /^\s{0,3}(```+|~~~+)/;
const MARKER = /^\s{0,3}>[ \t]?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(.*)$/i;
const LANGUAGE = /^callout-(note|tip|important|warning|caution)$/;

/** The kind a fence language names, or null for any other language. */
export function calloutKind(language: string): CalloutKind | null {
  return (LANGUAGE.exec(language.trim().toLowerCase())?.[1] as CalloutKind | undefined) ?? null;
}

function isQuote(line: string): boolean {
  return line.trimStart().startsWith(">");
}

/** A quote line without its marker `>` and the one space after it. */
function unquote(line: string): string {
  return line.replace(/^\s{0,3}>[ \t]?/, "");
}

/** A fence longer than any run of backticks in the body, so the body cannot end it. */
function fenceFor(body: string): string {
  const longest = Math.max(0, ...(body.match(/`+/g) ?? []).map((run) => run.length));
  return "`".repeat(Math.max(3, longest + 1));
}

export function calloutBlocks(markdown: string): string {
  if (!markdown.includes("[!")) return markdown;
  const lines = markdown.split("\n");
  const out: string[] = [];
  let fence: string | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fenceMark = FENCE.exec(line)?.[1];
    if (fenceMark) {
      if (fence === null) fence = fenceMark[0];
      else if (fenceMark[0] === fence) fence = null;
      out.push(line);
      continue;
    }
    const match = fence === null ? MARKER.exec(line) : null;
    // The marker only counts on the first line of a quote.
    if (!match || (i > 0 && isQuote(lines[i - 1]))) {
      out.push(line);
      continue;
    }

    const [, kind, first] = match;
    const body: string[] = first.trim() ? [first.trim()] : [];
    let end = i + 1;
    while (end < lines.length && isQuote(lines[end])) {
      body.push(unquote(lines[end]));
      end += 1;
    }
    const text = body.join("\n").trim();
    const mark = fenceFor(text);
    if (out.length > 0 && out[out.length - 1].trim() !== "") out.push("");
    out.push(`${mark}callout-${kind.toLowerCase()}`, text, mark);
    if (end < lines.length && lines[end].trim() !== "") out.push("");
    i = end - 1;
  }
  return out.join("\n");
}
