import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { openuiChatLibrary } from "@openuidev/react-ui/genui-lib";
import { createParser, createStreamingParser } from "@openuidev/lang-core";
import { ToolLoopAgent, isStepCount } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import {
  normalizeOpenUILang,
  OPENUI_TOOL_PART_TYPE,
  groupMessageParts,
} from "@overtchat/shared";
import { parseChatRequest } from "@/lib/chat/request";
import { countTextTokens } from "@/lib/chat/context-budget";
import {
  OPENUI_CHAT_LIBRARY_SPEC,
  OPENUI_TOOL_PROMPT,
  createOpenUITools,
  hasSuccessfulOpenUI,
  validateOpenUIProgram,
} from "./tools";

const valid = 'root = Card([TextContent("Revenue: 42")])';
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

describe("OpenUI tool contract", () => {
  beforeAll(() => {
    // Building the real tokenizer's vocabulary can exceed a test's 5s budget
    // on a busy runner. Pay that one-time cost in setup instead.
    countTextTokens("Initialize the chat tokenizer.");
  }, 30_000);

  it("uses the exact renderer spec and keeps the complete prompt under 8400 tokens", () => {
    expect(OPENUI_CHAT_LIBRARY_SPEC).toEqual(openuiChatLibrary.toSpec());
    expect(OPENUI_TOOL_PROMPT).toContain("@ToAssistant");
    expect(OPENUI_TOOL_PROMPT).toContain("text argument");
    expect(OPENUI_TOOL_PROMPT).toContain("@Reset");
    expect(OPENUI_TOOL_PROMPT).not.toContain("@Count");
    // Settings quote about 7,900 tokens; update that copy if this range moves.
    expect(countTextTokens(OPENUI_TOOL_PROMPT)).toBeGreaterThan(7400);
    expect(countTextTokens(OPENUI_TOOL_PROMPT)).toBeLessThan(8400);
  });
  it.each([undefined, null, 123, {}, [], true])(
    "safely ignores malformed streamed arguments: %j",
    (value) => {
      expect(normalizeOpenUILang(value)).toBe("");
    },
  );
  it("normalizes fenced programs and rejects programs without renderable content", () => {
    expect(validateOpenUIProgram("```openui\n" + valid + "\n```")).toBe(valid);
    for (const code of [
      "",
      "This is prose",
      'root = NoSuchComponent("hi")',
      "root = missing",
      "root = Card(null)",
      "root = Card([])",
      'root = Card([NoSuchComponent("hi")])',
      'root = Card([TextContent("Revenue: 42")',
    ]) {
      expect(() => validateOpenUIProgram(code)).toThrow();
    }
    expect(() => validateOpenUIProgram("root = Card([missing])")).toThrow(
      "Define every referenced statement: missing.",
    );
  });
  it.each([
    [
      "excess-args",
      'root = Card([TextContent("Revenue: 42")], [], 1, 2, 3, 4, 5)',
    ],
    [
      "type-mismatch",
      'root = Card([TextContent("Revenue: 42", "unsupported")])',
    ],
    [
      "null-required",
      'root = Card([TextContent("Revenue: 42"), TextContent(null)])',
    ],
    [
      "missing-required",
      'root = Card([TextContent("Revenue: 42"), TextContent()])',
    ],
    [
      "unknown-component",
      'root = Card([TextContent("Revenue: 42"), NoSuchComponent("hi")])',
    ],
    ["unresolved", 'root = Card([TextContent("Revenue: 42"), missing])'],
  ])("accepts upstream recovery for %s", async (diagnostic, ui) => {
    const rendererParser = createStreamingParser(
      openuiChatLibrary.toJSONSchema(),
      "Card",
    );
    rendererParser.set(ui.slice(0, Math.floor(ui.length / 2)));
    const parsed = rendererParser.set(ui, true);
    expect(parsed.root).toMatchObject({
      typeName: "Card",
      props: {
        children: [{ typeName: "TextContent", props: { text: "Revenue: 42" } }],
      },
    });
    if (diagnostic === "unresolved")
      expect(parsed.meta.unresolved).toEqual(["missing"]);
    else
      expect(parsed.meta.errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: diagnostic })]),
      );
    expect(validateOpenUIProgram(ui)).toBe(ui);
    await expect(
      createOpenUITools().present_openui.execute!(
        { ui, text: "Revenue: 42" },
        { toolCallId: "recovered", messages: [], context: {} },
      ),
    ).resolves.toEqual({ displayed: true, text: "Revenue: 42" });
  });
  it("guides layout choices and ships an example that parses cleanly", () => {
    expect(OPENUI_TOOL_PROMPT).toContain("render one card per item");
    expect(OPENUI_TOOL_PROMPT).toContain("at most 4 columns");
    expect(OPENUI_TOOL_PROMPT).toContain("Leave out a section rather than leaving it empty");
    expect(OPENUI_TOOL_PROMPT).toContain(
      "Use only image URLs that a tool result in this conversation returned.",
    );
    expect(OPENUI_TOOL_PROMPT).not.toContain("picsum");

    const example = OPENUI_TOOL_PROMPT.match(
      /Example - collection of items with pictures[^\n]*\n```\n([\s\S]*?)\n```/,
    )?.[1];
    expect(example).toBeDefined();
    const parsed = createParser(OPENUI_CHAT_LIBRARY_SPEC.schema!, "Card").parse(
      example!,
    );
    expect(parsed.meta).toMatchObject({
      incomplete: false,
      errors: [],
      unresolved: [],
      orphaned: [],
    });
    // Its stand-in pictures are refused, so a copied example gets repaired.
    expect(() => validateOpenUIProgram(example)).toThrow("not a real picture");
    const withRealImages = example!.replaceAll(
      "https://example.com/",
      "https://images.test/",
    );
    expect(validateOpenUIProgram(withRealImages)).toBe(withRealImages);
  });
  it("asks for layouts that follow the content and ships a second, different example", () => {
    expect(OPENUI_TOOL_PROMPT).toContain("Choose the layout from the shape of the content");
    expect(OPENUI_TOOL_PROMPT).toContain("Never use Tabs to split one list or ranking into categories");
    expect(OPENUI_TOOL_PROMPT).toContain("CardHeader, Callout and FollowUpBlock are optional");
    expect(OPENUI_TOOL_PROMPT).toContain("syntax reference only");

    const example = OPENUI_TOOL_PROMPT.match(
      /Example - items rated on two scales[^\n]*\n```\n([\s\S]*?)\n```/,
    )?.[1];
    expect(example).toBeDefined();
    const parsed = createParser(OPENUI_CHAT_LIBRARY_SPEC.schema!, "Card").parse(
      example!,
    );
    expect(parsed.meta).toMatchObject({
      incomplete: false,
      errors: [],
      unresolved: [],
      orphaned: [],
    });
    expect(
      (parsed.root!.props.children as { typeName: string }[]).map(
        (child) => child.typeName,
      ),
    ).toEqual(["TextContent", "ScatterChart", "Table"]);
    expect(validateOpenUIProgram(example)).toBe(example);
  });
  it.each([
    [
      "an empty section",
      'root = Card([b])\nb = SectionBlock([s1, s2])\ns1 = SectionItem("a", "Loud", [t])\ns2 = SectionItem("b", "Dry", [])\nt = TextContent("Hi")',
      'SectionItem "Dry" has no content',
    ],
    [
      "a section whose content was never defined",
      'root = Card([b])\nb = SectionBlock([s1, s2])\ns1 = SectionItem("a", "Loud", [t])\ns2 = SectionItem("b", "Dry", [t2, t3])\nt = TextContent("Hi")',
      "Define every referenced statement: t2, t3.",
    ],
    [
      "an empty tab",
      'root = Card([tabs])\ntabs = Tabs([a, b])\na = TabItem("a", "One", [t])\nb = TabItem("b", "Two", [])\nt = TextContent("Hi")',
      'TabItem "Two" has no content',
    ],
  ])("rejects %s", (_, ui, message) => {
    expect(() => validateOpenUIProgram(ui)).toThrow(message);
  });
  it.each([
    ["Image", (src: string) => `root = Card([Image("Poster", "${src}")])`],
    ["ImageBlock", (src: string) => `root = Card([ImageBlock("${src}")])`],
    [
      "ImageGallery",
      (src: string) => `root = Card([ImageGallery([{src: "${src}", alt: "Poster"}])])`,
    ],
    [
      "ListItem",
      (src: string) =>
        `root = Card([ListBlock([i], "image")])\ni = ListItem("Film", "2026", {src: "${src}", alt: "Poster"})`,
    ],
    [
      "ImageTextLarge",
      (src: string) =>
        `root = Card([CompositeCardBlock([c])])\nc = CompositeCardItem("f", h, [Text("text", "Fun")])\nh = ImageTextLarge("${src}", "Poster", "Film")`,
    ],
  ])("checks the picture of %s", (_, program) => {
    for (const src of [
      "poster.jpg",
      "/images/poster.jpg",
      "data:image/png;base64,AAAA",
      "https://picsum.photos/seed/film/800/500",
      "https://via.placeholder.com/300",
      "https://example.com/poster.jpg",
    ]) {
      expect(() => validateOpenUIProgram(program(src)), src).toThrow(
        "not a real picture",
      );
    }
    for (const src of [
      "https://image.tmdb.org/t/p/w500/poster.jpg",
      "http://images.test/poster.jpg",
      "/api/uploads/a1_B-2",
    ]) {
      expect(validateOpenUIProgram(program(src)), src).toBe(program(src));
    }
  });
  it.each(['data = Query("load", {})', 'save = Mutation("save", {})'])(
    "still rejects unsupported data sources: %s",
    (statement) => {
      expect(() => validateOpenUIProgram(`${valid}\n${statement}`)).toThrow(
        "Query and Mutation are unavailable",
      );
    },
  );
  it("persists readable content with the successful tool output", async () => {
    const result = await createOpenUITools().present_openui.execute!(
      { ui: valid, text: "Revenue: 42" },
      { toolCallId: "t", messages: [], context: {} },
    );
    expect(result).toEqual({ displayed: true, text: "Revenue: 42" });
    expect(
      groupMessageParts([
        {
          type: OPENUI_TOOL_PART_TYPE,
          toolCallId: "t",
          state: "output-available",
          input: { ui: valid, text: "Revenue: 42" },
          output: result,
        },
      ])[0].kind,
    ).toBe("openui");
  });
  it("lets the real SDK repair a failed call and stops on the successful presentation", async () => {
    let calls = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [
          {
            type: "tool-call",
            toolCallId: `t${++calls}`,
            toolName: "present_openui",
            input: JSON.stringify({
              ui: calls === 1 ? " " : valid,
              text: "Revenue: 42",
            }),
          },
        ],
        finishReason: { unified: "tool-calls", raw: "tool-calls" },
        usage,
        warnings: [],
      }),
    });
    const result = await new ToolLoopAgent({
      model,
      tools: createOpenUITools(),
      stopWhen: [isStepCount(4), hasSuccessfulOpenUI],
    }).generate({ prompt: "Show revenue" });
    expect(calls).toBe(2);
    expect(
      result.steps[0].content.some((part) => part.type === "tool-error"),
    ).toBe(true);
    expect(result.toolResults[0].output).toEqual({
      displayed: true,
      text: "Revenue: 42",
    });
  });
  it.each([
    [{}, false, false],
    [{ openuiEnabled: true, forceOpenUI: true }, false, false],
    [
      { openuiSupported: true, openuiEnabled: false, forceOpenUI: true },
      false,
      true,
    ],
    [{ openuiSupported: true, openuiEnabled: true }, true, false],
  ])(
    "negotiates capability independently from preference: %j",
    async (flags, enabled, forced) => {
      const parsed = await parseChatRequest(
        new Request("http://localhost/api/chat", {
          method: "POST",
          body: JSON.stringify({
            ...flags,
            chatId: "chat",
            modelConfigId: "model",
            messages: [
              {
                id: "u",
                role: "user",
                parts: [{ type: "text", text: "hello" }],
              },
            ],
          }),
        }),
      );
      expect(parsed.openuiEnabled).toBe(enabled);
      expect(parsed.forceOpenUI).toBe(forced);
    },
  );
});
