import "server-only";
import { tool, type StopCondition, type ToolSet } from "ai";
import { z } from "zod";
import {
  createParser,
  generateSystemPrompt,
  type LibrarySpec,
} from "@openuidev/lang-core";
import {
  OPENUI_PRESENT_TOOL_NAME,
  OPENUI_MAX_PROGRAM_LENGTH,
  normalizeOpenUILang,
  type OpenUIToolOutput,
} from "@overtchat/shared";
import chatLibrarySpecJson from "./chat-library-spec.json";

export const OPENUI_CHAT_LIBRARY_SPEC =
  chatLibrarySpecJson as unknown as LibrarySpec;

// The upstream Layout notes suggest placeholder photos, which models then show
// in place of the real item. Replace that note with the rule enforced below.
const UPSTREAM_PLACEHOLDER_IMAGE_NOTE =
  "- Use real, publicly accessible image URLs (e.g. https://picsum.photos/seed/KEYWORD/800/500). Never hallucinate image URLs.";
const IMAGE_SOURCE_NOTE =
  "- Use only image URLs that a tool result in this conversation returned. Never invent image URLs or use placeholder images.";

// Hosts that only serve stand-in pictures. The prompt's example uses
// example.com, so a model that copies it verbatim is asked to repair.
const PLACEHOLDER_IMAGE_HOSTS = [
  "picsum.photos",
  "placehold.co",
  "placehold.it",
  "placeholder.com",
  "dummyimage.com",
  "fakeimg.pl",
  "loremflickr.com",
  "source.unsplash.com",
  "example.com",
  "example.org",
  "example.net",
];

// Two deliberately different layouts: with a single example, models reuse its
// structure for every answer.
const CARD_LIST_EXAMPLE = `Example - collection of items with pictures, one card per item (syntax reference only; choose the layout from the content, not from this example; the image URLs stand in for URLs taken from tool results):
\`\`\`
root = Card([header, films, followUps], sources)
header = CardHeader("Comedies this year", "Sorted by critic score")
films = CompositeCardBlock([f1, f2])
f1 = CompositeCardItem("night-shift", h1, [why1, tags1])
h1 = ImageTextLarge("https://example.com/night-shift.jpg", "Night Shift Heroes poster", "Night Shift Heroes", "2026 · Comedy")
why1 = Text("text", "Two security guards turn a museum heist into slapstick chaos.")
tags1 = TagBlock(["Critics 94 %", "In cinemas"])
f2 = CompositeCardItem("last-picnic", h2, [why2, tags2])
h2 = ImageTextLarge("https://example.com/last-picnic.jpg", "The Last Picnic poster", "The Last Picnic", "2026 · Comedy")
why2 = Text("text", "A family reunion where every secret comes out before dessert.")
tags2 = TagBlock(["Critics 91 %", "Streaming"])
followUps = FollowUpBlock([q1])
q1 = FollowUpItem("Where can I stream The Last Picnic?")
sources = [{title: "Best comedies of the year", sourceName: "Film Review Site", url: "https://example.com/best-comedies"}]
\`\`\``;

const RATED_ITEMS_EXAMPLE = `Example - items rated on two scales, answer first, without header or tabs:
\`\`\`
root = Card([answer, matrix, ranking])
answer = TextContent("Start with the URL allowlist: least effort for clear impact.")
matrix = ScatterChart([quick, larger], "Effort (1-5)", "Impact (1-5)")
quick = ScatterSeries("Quick wins", [Point(1, 4), Point(2, 5)])
larger = ScatterSeries("Larger projects", [Point(4, 5), Point(5, 3)])
ranking = Table([idea, effort, impact])
idea = Col("Idea", ["URL allowlist", "Parse errors", "Loop syntax", "Schema version"])
effort = Col("Effort", [1, 2, 4, 5], "number")
impact = Col("Impact", [4, 5, 5, 3], "number")
\`\`\``;

export const OPENUI_TOOL_PROMPT = generateSystemPrompt({
  library: OPENUI_CHAT_LIBRARY_SPEC,
  promptOptions: {
    examples: [CARD_LIST_EXAMPLE, RATED_ITEMS_EXAMPLE],
    toolCalls: false,
    bindings: true,
    builtinFunctions: false,
    preamble: [
      "Interactive UI (OpenUI):",
      `When a response benefits from interactive visual components (charts, large or interactive data tables, forms, dashboards, KPI cards, carousels, tabs, or step-by-step guides) or when the user asks for an interactive UI, render the interface by calling ${OPENUI_PRESENT_TOOL_NAME}.`,
      "For ordinary prose, coding questions, simple conversational answers, or a plain comparison of a few values (a Markdown table), where rich UI components add no value, respond normally in Markdown without calling the tool.",
      `When calling ${OPENUI_PRESENT_TOOL_NAME}, set the ui argument to valid OpenUI Lang without markdown code fences, make the tool call the entire response, and never output OpenUI Lang as assistant text.`,
    ].join(" "),
    additionalRules: [
      "Only use components and actions in this library. Query and Mutation are unavailable; use chat tools to obtain data before presentation.",
      "Provide a complete readable equivalent in the text argument, including important values, labels and sources. It is used for copy, speech, search and fallback; do not repeat it as assistant prose.",
      `When using ${OPENUI_PRESENT_TOOL_NAME}, FollowUpBlock clicks, Button @ToAssistant actions, and Form submissions start a new user turn automatically.`,
      "Choose the layout from the shape of the content, not from habit: a ranking or comparison of many items → Table or a numbered ListBlock; two scores per item (effort and impact, price and quality) → ScatterChart plus Table; a process → Steps; a few headline numbers → OverviewCardBlock; key/value facts → EntityList or SnippetCardBlock; change over time → LineChart or AreaChart; shares of a whole → PieChart; an explanation → MarkDownRenderer or SectionBlock; things with pictures → cards as described below. Build the answer around one main component and add at most two supporting ones.",
      "Use Tabs only for parallel views of similar size that the user switches between, such as the same data per year or per platform. Never use Tabs to split one list or ranking into categories; show it in one Table or ListBlock with a column or Tag for the category.",
      "CardHeader, Callout and FollowUpBlock are optional. Add a CardHeader only when its title says more than the question, at most one Callout and only for a warning or the single key takeaway, and at most three follow-ups. Open with the main component or one sentence of answer when that is clearer.",
      "Keep each item's picture and facts together. For a collection of things with pictures (films, series, books, products, places, recipes), render one card per item: a CompositeCardBlock whose items have an ImageTextLarge header (picture, title, short meta line) and the details in the body (one Text sentence, a TagBlock for short facts such as rating, genre or price), or a VisualCardBlock when one short line per item is enough. Never show those pictures in an ImageGallery or Carousel with the details in a separate Table or list.",
      "Use Table only for short comparable values: at most 4 columns, every cell a number, date, name or a few words. Put sentences in card bodies, ListItem subtitles or TextContent. Wide tables are cut off on phones.",
      "Give every SectionItem, TabItem and AccordionItem at least one content component, and define every statement it references. Leave out a section rather than leaving it empty.",
      "Use only image URLs that a tool result in this conversation returned (search results, fetched pages, uploads). Never invent or guess image URLs and never use placeholder images; without a real picture, choose a component without one.",
      "When the answer relies on sources, pass them on Card so their links appear under the interface.",
    ],
  },
}).replace(UPSTREAM_PLACEHOLDER_IMAGE_NOTE, IMAGE_SOURCE_NOTE);

const parser = createParser(OPENUI_CHAT_LIBRARY_SPEC.schema!, "Card");

export function validateOpenUIProgram(ui: unknown): string {
  const code = normalizeOpenUILang(ui).trim();
  if (!code) throw new Error("OpenUI program cannot be empty.");
  if (code.length > OPENUI_MAX_PROGRAM_LENGTH)
    throw new Error("OpenUI program is too large. Simplify the interface.");
  const parsed = parser.parse(code);
  // Match the upstream Renderer: diagnostics describe recovery (dropped args,
  // invalid children, unresolved references), not necessarily a failed UI.
  // Unlike Renderer we can ask the model to repair, so a truncated program or
  // one that recovers to an empty Card still fails instead of showing nothing.
  const children = parsed.root?.props.children;
  if (
    !parsed.root ||
    parsed.meta.incomplete ||
    !Array.isArray(children) ||
    !children.length
  ) {
    const errors = parsed.meta.errors
      .filter((error) => error.severity !== "warning")
      .slice(0, 3)
      .map((error) => error.message)
      .join("; ");
    const unresolved = parsed.meta.unresolved.slice(0, 3).join(", ");
    throw new Error(
      `Invalid OpenUI program. Fix it and call present_openui again: ${
        parsed.meta.incomplete
          ? "The program is incomplete; close every call, list and string."
          : errors ||
            (unresolved
              ? `Define every referenced statement: ${unresolved}.`
              : "Provide a Card root with at least one renderable child.")
      }`,
    );
  }
  if (parsed.queryStatements.length || parsed.mutationStatements.length) {
    throw new Error(
      "Query and Mutation are unavailable in this interface. Obtain data with chat tools first and include it in the UI.",
    );
  }
  const problems = contentProblems(parsed.root);
  if (problems.length) {
    const unresolved = parsed.meta.unresolved.slice(0, 3).join(", ");
    throw new Error(
      `Invalid OpenUI program. Fix it and call present_openui again: ${[
        ...problems.slice(0, 3),
        ...(unresolved ? [`Define every referenced statement: ${unresolved}.`] : []),
      ].join(" ")}`,
    );
  }
  return code;
}

type ParsedElement = {
  type: "element";
  typeName: string;
  props: Record<string, unknown>;
};

function isElement(value: unknown): value is ParsedElement {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "element" &&
    typeof (value as { typeName?: unknown }).typeName === "string"
  );
}

const SECTION_TYPES = new Set(["SectionItem", "TabItem", "AccordionItem"]);

/** Where each component keeps the picture it shows. */
const IMAGE_SOURCES: Record<string, (props: Record<string, unknown>) => unknown[]> = {
  Image: (props) => [props.src],
  ImageBlock: (props) => [props.src],
  ImageText: (props) => [props.src],
  ImageTextLarge: (props) => [props.src],
  VisualCardItem: (props) => [props.bgImageSrc],
  ContextCardItem: (props) => [props.bgImageSrc],
  ListItem: (props) => [(props.image as { src?: unknown } | undefined)?.src],
  ImageGallery: (props) =>
    Array.isArray(props.images)
      ? props.images.map((image) => (image as { src?: unknown } | null)?.src)
      : [],
};

/** A picture the model found, rather than one it made up or a stand-in. */
export function isUsableImageUrl(src: string): boolean {
  if (/^\/api\/uploads\/[\w-]+$/.test(src)) return true;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  const host = url.hostname.toLowerCase();
  return !PLACEHOLDER_IMAGE_HOSTS.some(
    (placeholder) => host === placeholder || host.endsWith(`.${placeholder}`),
  );
}

/**
 * Content that parses but renders badly: sections without content and
 * pictures without a real source. Only literal values are checked; bound or
 * computed values are left to the renderer.
 */
function contentProblems(root: unknown): string[] {
  const problems: string[] = [];
  const visit = (value: unknown, depth: number) => {
    if (depth > 64 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    if (isElement(value)) {
      const { typeName, props } = value;
      if (SECTION_TYPES.has(typeName)) {
        const content = props.content;
        if (content == null || (Array.isArray(content) && content.length === 0)) {
          const label =
            typeof props.trigger === "string" ? props.trigger : typeName;
          problems.push(
            `${typeName} "${label}" has no content; give it at least one defined component or remove it.`,
          );
        }
      }
      for (const src of IMAGE_SOURCES[typeName]?.(props) ?? []) {
        if (typeof src === "string" && !isUsableImageUrl(src)) {
          problems.push(
            `${typeName} uses the image URL "${src.slice(0, 120)}", which is not a real picture from a tool result; use an image URL a tool returned or a component without an image.`,
          );
        }
      }
      for (const prop of Object.values(props)) visit(prop, depth + 1);
      return;
    }
    for (const prop of Object.values(value)) visit(prop, depth + 1);
  };
  visit(root, 0);
  return problems;
}

/** A failed presentation must remain visible to the model for a bounded repair. */
export const hasSuccessfulOpenUI: StopCondition<ToolSet> = ({ steps }) =>
  steps
    .at(-1)
    ?.toolResults.some(
      (result) =>
        result.toolName === OPENUI_PRESENT_TOOL_NAME &&
        typeof result.output === "object" &&
        result.output !== null &&
        "displayed" in result.output &&
        result.output.displayed === true,
    ) ?? false;

export function createOpenUITools() {
  return Object.freeze({
    [OPENUI_PRESENT_TOOL_NAME]: tool<
      { ui: string; text: string },
      OpenUIToolOutput,
      Record<string, never>
    >({
      description:
        "Render a complete OpenUI Lang interface (charts, tables, forms, cards, tabs, steps, follow-up actions) inline in the chat. The interactive_ui skill defines the language; load it first unless it is already loaded.",
      inputSchema: z.object({
        ui: z
          .string()
          .max(OPENUI_MAX_PROGRAM_LENGTH)
          .describe("A complete OpenUI Lang program with Card as its root"),
        text: z
          .string()
          .trim()
          .min(1)
          .max(32_000)
          .describe(
            "Complete readable equivalent of the answer, including important data, labels and sources; used for fallback, copy, speech and search.",
          ),
      }),
      execute: async ({ ui, text }) => {
        validateOpenUIProgram(ui);
        return { displayed: true as const, text };
      },
      toModelOutput: () => ({ type: "json", value: { displayed: true } }),
    }),
  });
}

export const OPENUI_TOOL_ORDER = Object.freeze([
  OPENUI_PRESENT_TOOL_NAME,
] as const);
