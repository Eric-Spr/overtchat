import type { UIMessage } from "ai";

export const CHAT_RESPONSE_PROFILES = ["auto", "brief", "technical", "visual"] as const;
export type ChatResponseProfile = (typeof CHAT_RESPONSE_PROFILES)[number];

export function isChatResponseProfile(value: unknown): value is ChatResponseProfile {
  return typeof value === "string" && (CHAT_RESPONSE_PROFILES as readonly string[]).includes(value);
}

// Released versions are frozen: changing an instruction requires a new "-vN" id.
export const VOICE_RESPONSE_STYLE_V1 = "For this response only: your answer will be spoken aloud. Keep it concise, natural, and easy to follow when heard, unless the user asks for detail. Avoid unnecessary visual formatting or reading raw URLs. Still provide requested code, sources, and other useful material in the chat. If a likely speech transcription error changes the meaning, ask a brief clarifying question.";

const RESPONSE_PROFILE_TEXT_V1 = {
  auto: `For this response only: lead with the answer, without a preamble or a closing recap. Choose the presentation from the content:
- Two or more comparable options or values: a compact table.
- A procedure with more than two steps: numbered steps.
- An important note, tip, prerequisite, warning or risk: a short GitHub-style callout such as > [!NOTE] or > [!WARNING] on its own line, followed by the callout body.
- Metrics, trends or comparisons that benefit from interaction: OpenUI when available.
- Architecture or data flow with more than three nodes: Mermaid.
- A substantial standalone report, plan, letter or long code file: create a document when available and keep only a brief summary in chat.
- An ordinary explanation or short answer: concise Markdown.
Use short headings and bullets where they aid scanning, and keep prose paragraphs to at most two sentences. Never add cards, charts, callouts, emojis or decoration to a simple answer.`,
  brief: "For this response only: lead with the direct answer. Use at most five short bullets or five short sentences, whichever is clearer. Include only essential caveats and next steps. Omit headings, tables, callouts, visualizations and a closing recap unless the user explicitly asks for one.",
  technical: "For this response only: be precise and implementation-oriented. State material assumptions and constraints, use exact identifiers and paths, put commands, configuration and code in fenced blocks with language tags, and use numbered steps for procedures. Compare two or more technical options or trade-offs in a compact table. Keep explanations concise, mark uncertainty explicitly, and omit generic introductions and closing recaps.",
  visual: "For this response only: make the answer easy to scan, using richer presentation only when it adds value. Lead with the answer, use short headings and bullets, tables for comparisons, and GitHub-style callouts for genuinely important notes or risks. Use OpenUI for interactive metrics, trends or dashboards when available, Mermaid for a process or architecture with more than three nodes, and a document for substantial standalone content. Keep simple answers in concise Markdown without cards, charts, emojis or decoration.",
} as const;

const RESPONSE_PROFILE_IDS = Object.fromEntries(
  CHAT_RESPONSE_PROFILES.map((profile) => [`${profile}-v1`, profile]),
) as Record<string, ChatResponseProfile>;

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
    metadata.responseProfile = `${profile}-v1`;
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
    if (typeof profileId === "string" && Object.hasOwn(RESPONSE_PROFILE_IDS, profileId)) {
      const profile = RESPONSE_PROFILE_IDS[profileId];
      parts.push(responseStylePart(RESPONSE_PROFILE_TEXT_V1[profile]));
    }
    return parts.length === message.parts.length ? message : { ...message, parts };
  });
}
