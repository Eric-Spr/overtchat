/**
 * Models write an alert as a GitHub quote: `> [!WARNING]` on its own line, then
 * the body. The native Markdown view has them switched off (its alerts carry a
 * fixed English title and cannot be translated), so the marker would show as
 * text. It is replaced by the alert's translated name in bold, and the quote
 * keeps its own style. `> [!NOTE] text` keeps its text after the name.
 */
export const CALLOUT_KINDS = ["note", "tip", "important", "warning", "caution"] as const;
export type CalloutKind = (typeof CALLOUT_KINDS)[number];

const FENCE = /^\s{0,3}(```+|~~~+)/;
const MARKER = /^(\s{0,3}>[ \t]?)\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(.*)$/i;

export function calloutTitles(markdown: string, title: (kind: CalloutKind) => string): string {
  if (!markdown.includes("[!")) return markdown;
  const lines = markdown.split("\n");
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fenceMark = FENCE.exec(line)?.[1];
    if (fenceMark) {
      if (fence === null) fence = fenceMark[0];
      else if (fenceMark[0] === fence) fence = null;
      continue;
    }
    if (fence !== null) continue;
    const match = MARKER.exec(line);
    if (!match) continue;
    // The marker only counts on the first line of a quote.
    if (i > 0 && lines[i - 1].trimStart().startsWith(">")) continue;
    const [, prefix, kind, rest] = match;
    const name = title(kind.toLowerCase() as CalloutKind);
    lines[i] = rest.trim() ? `${prefix}**${name}:** ${rest.trim()}` : `${prefix}**${name}**`;
  }
  return lines.join("\n");
}
