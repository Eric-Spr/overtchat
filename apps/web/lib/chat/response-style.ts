import type { UIMessage } from "ai";
import { CREATE_DOCUMENT_TOOL_NAME, OPENUI_PRESENT_TOOL_NAME, VIEW_SKILL_TOOL_NAME } from "@overtchat/shared";

export const CHAT_RESPONSE_PROFILES = ["auto", "brief", "technical", "visual"] as const;
export type ChatResponseProfile = (typeof CHAT_RESPONSE_PROFILES)[number];

export function isChatResponseProfile(value: unknown): value is ChatResponseProfile {
  return typeof value === "string" && (CHAT_RESPONSE_PROFILES as readonly string[]).includes(value);
}

// Released versions are frozen: changing an instruction requires a new "-vN" id.
export const VOICE_RESPONSE_STYLE_V1 = "For this response only: your answer will be spoken aloud. Keep it concise, natural, and easy to follow when heard, unless the user asks for detail. Avoid unnecessary visual formatting or reading raw URLs. Still provide requested code, sources, and other useful material in the chat. If a likely speech transcription error changes the meaning, ask a brief clarifying question.";

// Names the tools the chat route offers; a tool that is not offered is not used.
const ROUTING_V1 = `Choose the format by content. What the user explicitly asks for always wins.
- Ordinary explanation or short answer: concise Markdown.
- Two or more comparable options or values: a compact Markdown table, even when ${OPENUI_PRESENT_TOOL_NAME} is offered.
- A procedure with more than two steps: numbered steps.
- An important note, prerequisite or risk: one short callout (> [!NOTE] or > [!WARNING] on its own line, then the body).
- Architecture or data flow with more than three nodes: a Mermaid code block.
- Charts, trends, dashboards, KPI cards or forms the user can interact with: ${OPENUI_PRESENT_TOOL_NAME}, only if the interactive_ui skill is listed or loaded (call ${VIEW_SKILL_TOOL_NAME} with its id first if it is not loaded yet); then follow its rules, make the call the whole reply and do not repeat its content in Markdown. Otherwise use a Markdown table.
- A substantial standalone result the user will keep, revise or download (a report, plan, letter, long code file, web page; roughly 300 words or more): ${CREATE_DOCUMENT_TOOL_NAME}, only if that tool is offered; put the full content in the document and reply with one or two sentences. Otherwise answer in chat.`;

const RESPONSE_PROFILE_TEXT_V1 = {
  auto: `For this response only: lead with the answer, without a preamble or a closing recap.
${ROUTING_V1}
Use short headings and bullets where they aid scanning, and keep prose paragraphs to at most two sentences. Never add cards, charts, callouts, emojis or decoration to a simple answer.`,
  brief: `For this response only: lead with the direct answer. Use at most five short bullets or five short sentences, whichever is clearer. Include only essential caveats and next steps. Omit headings, tables, callouts, diagrams and a closing recap, and do not call ${OPENUI_PRESENT_TOOL_NAME} or ${CREATE_DOCUMENT_TOOL_NAME}, unless the user explicitly asks for them.`,
  technical: `For this response only: be precise and implementation-oriented. State material assumptions and constraints, use exact identifiers and paths, put commands, configuration and code in fenced blocks with language tags, and use numbered steps for procedures. Compare two or more technical options or trade-offs in a compact Markdown table. Use a Mermaid block only for architecture or data flow with more than three nodes. Use ${CREATE_DOCUMENT_TOOL_NAME} only for a complete standalone file or specification, and do not call ${OPENUI_PRESENT_TOOL_NAME} unless the user asks for an interactive interface. Keep explanations concise, mark uncertainty explicitly, and omit generic introductions and closing recaps.`,
  visual: `For this response only: make the answer easy to scan and use richer presentation wherever it adds value. Lead with the answer and use short headings and bullets.
${ROUTING_V1}
Prefer ${OPENUI_PRESENT_TOOL_NAME}, when it is offered, for numeric data with trends or comparisons across several values. Keep simple answers in concise Markdown without cards, charts, emojis or decoration.`,
} as const;

// v2: Interactive UI, when the user turned it on for the message, outranks the
// profile. In v1 the profile said "a Markdown table, even when present_openui is
// offered", and a model read that as overriding the user's own choice.
const PRECEDENCE_V2 = `The instructions of Interactive UI, when this message carries them (the user turned it on), decide the format of the main content; use the choices below only for what they leave open.`;

const ROUTING_V2 = `Choose the format by content. What the user explicitly asks for always wins. ${PRECEDENCE_V2}
- Ordinary explanation or short answer: concise Markdown.
- Two or more comparable options or values: a compact Markdown table.
- A procedure with more than two steps: numbered steps.
- An important note, prerequisite or risk: one short callout (> [!NOTE] or > [!WARNING] on its own line, then the body).
- Architecture or data flow with more than three nodes: a Mermaid code block.
- Charts, trends, dashboards, KPI cards or forms the user can interact with: ${OPENUI_PRESENT_TOOL_NAME}, only if the interactive_ui skill is listed or loaded (call ${VIEW_SKILL_TOOL_NAME} with its id first if it is not loaded yet); then follow its rules, make the call the whole reply and do not repeat its content in Markdown. Otherwise use a Markdown table.
- A substantial standalone result the user will keep, revise or download (a report, plan, letter, long code file, web page; roughly 300 words or more): ${CREATE_DOCUMENT_TOOL_NAME}, only if that tool is offered; put the full content in the document and reply with one or two sentences. Otherwise answer in chat.`;

const RESPONSE_PROFILE_TEXT_V2 = {
  auto: `For this response only: lead with the answer, without a preamble or a closing recap.
${ROUTING_V2}
Use short headings and bullets where they aid scanning, and keep prose paragraphs to at most two sentences. Never add cards, charts, callouts, emojis or decoration to a simple answer.`,
  brief: `For this response only: lead with the direct answer. Use at most five short bullets or five short sentences, whichever is clearer. Include only essential caveats and next steps. Omit headings, tables, callouts, diagrams and a closing recap, and do not call ${OPENUI_PRESENT_TOOL_NAME} or ${CREATE_DOCUMENT_TOOL_NAME}, unless the user explicitly asks for them. ${PRECEDENCE_V2}`,
  technical: `For this response only: be precise and implementation-oriented. State material assumptions and constraints, use exact identifiers and paths, put commands, configuration and code in fenced blocks with language tags, and use numbered steps for procedures. Compare two or more technical options or trade-offs in a compact Markdown table. Use a Mermaid block only for architecture or data flow with more than three nodes. Use ${CREATE_DOCUMENT_TOOL_NAME} only for a complete standalone file or specification, and do not call ${OPENUI_PRESENT_TOOL_NAME} unless the user asks for an interactive interface. ${PRECEDENCE_V2} Keep explanations concise, mark uncertainty explicitly, and omit generic introductions and closing recaps.`,
  visual: `For this response only: make the answer easy to scan and use richer presentation wherever it adds value. Lead with the answer and use short headings and bullets.
${ROUTING_V2}
Prefer ${OPENUI_PRESENT_TOOL_NAME}, when it is offered, for numeric data with trends or comparisons across several values. Keep simple answers in concise Markdown without cards, charts, emojis or decoration.`,
} as const;

// v3: a source badge backs a claim; it doesn't replace a link to the thing
// the reader wants to open. Keep the compact profile's no-table default.
const DIRECT_LINKS_V3 = `Make destinations clickable where mentioned: [name](URL). Use only URLs from the user or tools. Link products to the manufacturer's exact model page, plus a direct [retailer offer](URL) for buying, prices or availability. Skip missing links, homepages and search pages.`;

function responseProfileV3(profile: ChatResponseProfile): string {
  const layout = profile === "brief"
    ? "one short bullet per model"
    : "a compact Markdown table first if comparing (linked names, no images in cells), then one short section per model";
  return `${RESPONSE_PROFILE_TEXT_V2[profile]}
${DIRECT_LINKS_V3}
For physical product recommendations, overviews and comparisons, unless asked otherwise: ${layout}. Give each a linked name, one ![model](photo-URL) on its own line and one decisive trade-off. Omit just the photo if none matches the exact variant.`;
}

/** Every released instruction by its stored id. Versions never change once released. */
const RESPONSE_PROFILE_TEXT: Record<string, string> = Object.fromEntries(
  CHAT_RESPONSE_PROFILES.flatMap((profile) => [
    [`${profile}-v1`, RESPONSE_PROFILE_TEXT_V1[profile]],
    [`${profile}-v2`, RESPONSE_PROFILE_TEXT_V2[profile]],
    [`${profile}-v3`, responseProfileV3(profile)],
  ]),
);
/** The version a new turn is stored with. */
const CURRENT_PROFILE_VERSION = "v3";

function responseStylePart(text: string) {
  return {
    type: "text" as const,
    text: `\n[Response style]\n${text}\n[/Response style]`,
  };
}

export function withTurnResponseStyle(
  message: UIMessage,
  style: "text" | "voice",
  profile: ChatResponseProfile | null = null,
): UIMessage {
  // Incoming metadata must not choose a historical instruction version.
  const metadata = { ...(message.metadata as Record<string, unknown> | undefined) };
  delete metadata.responseStyle;
  delete metadata.responseProfile;
  if (style === "voice") {
    metadata.responseStyle = "voice-v1";
  } else if (profile) {
    metadata.responseProfile = `${profile}-${CURRENT_PROFILE_VERSION}`;
  }
  const rest = { ...message };
  delete rest.metadata;
  return Object.keys(metadata).length ? { ...rest, metadata } : rest;
}

/** Presentation hints on their original user turns, never mutations of system/history. */
export function withResponseStyle(messages: UIMessage[]): UIMessage[] {
  return messages.map((message) => {
    if (message.role !== "user") return message;
    const metadata = message.metadata as Record<string, unknown> | undefined;
    const parts = [...message.parts];

    if (metadata?.responseStyle === "voice-v1") {
      parts.push(responseStylePart(VOICE_RESPONSE_STYLE_V1));
    }
    const profileId = metadata?.responseProfile;
    if (typeof profileId === "string" && Object.hasOwn(RESPONSE_PROFILE_TEXT, profileId)) {
      parts.push(responseStylePart(RESPONSE_PROFILE_TEXT[profileId]));
    }
    return parts.length === message.parts.length ? message : { ...message, parts };
  });
}
