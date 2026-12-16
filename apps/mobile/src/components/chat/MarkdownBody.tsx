import * as Clipboard from "expo-clipboard";
import { memo, useCallback, useMemo } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import {
  EnrichedMarkdownText,
  type LinkPressEvent,
  type MarkdownCodeBlock,
  type MarkdownRenderers,
  type MarkdownStyle,
  type TextSelectionMenuConfig,
} from "react-native-enriched-markdown";
import { codeFileLinkName, type CodeExecutionFile } from "@overtchat/shared";
import { getApiBase, getAuthCookie } from "@/lib/api";
import { readRichBlock } from "@/lib/chat/rich-blocks";
import { useTheme } from "@/lib/theme";
import { toastError, toastSuccess } from "@/lib/toast";
import {
  applyCitationsToMarkdown,
  CITATION_SCHEME,
  linkTarget,
  type SourceLookup,
} from "@/lib/chat/citations";
import { separateFileLinks } from "@/lib/chat/code-file-links";
import { fenceCode, proseCopyText } from "@/lib/chat/code-text";
import { calloutBlocks, calloutKind, type CalloutKind } from "@/lib/chat/markdown-callouts";
import { readTable, tableBlocks, type ParsedTable } from "@/lib/chat/markdown-tables";
import { holdTrailingDollar } from "@/lib/chat/streaming-math";
import { CodeExecutionFiles, useSaveFile } from "./CodeExecutionFiles";
import { MarkdownTable } from "./MarkdownTable";
import { RichBlock } from "./RichBlocks";

const NO_FILES: ReadonlyMap<string, CodeExecutionFile> = new Map();
// A single newline in a reply is a line break. `$...$` and `$$...$$` are math;
// the parser leaves a `$` beside a space, letter or digit alone, so prices stay text.
const MD4C_FLAGS = { hardSoftBreaks: true, latexMath: true, admonitions: false };
// Thinking text and agent transcripts keep their dollars as text: there one is
// far more often price shorthand ("3.8 pts/$") or a shell variable.
const MD4C_FLAGS_NO_MATH = { ...MD4C_FLAGS, latexMath: false };
// While a block is still being written it shows as it grows; a code block is
// highlighted once, when its fence closes, instead of on every chunk.
const STREAMING = { codeBlockMode: "progressive", tableMode: "progressive" } as const;

/** `cell` is the text of one table cell: compact, with no space around it. */
type Variant = "body" | "reply" | "thinking" | "cell";

/**
 * Markdown drawn by the platform's own text views, so a long reply or code
 * block is laid out natively and an update changes only what it appended.
 */
export const MarkdownBody = memo(function MarkdownBody({
  text,
  variant = "body",
  sourceLookup,
  codeFiles = NO_FILES,
  streaming = false,
  math = true,
  richBlocks = false,
  selectable = false,
}: {
  text: string;
  variant?: Variant;
  sourceLookup?: SourceLookup;
  /** Files the conversation's runs returned, which replies link by name. */
  codeFiles?: ReadonlyMap<string, CodeExecutionFile>;
  /** The text is still being written. */
  streaming?: boolean;
  /** Read `$...$` and `$$...$$` as formulas. Thinking text never does. */
  math?: boolean;
  /** Draw chat Rich Blocks (`verdict`, `stats`, …); documents keep raw code. */
  richBlocks?: boolean;
  /**
   * The reader can select part of the text, and hold a table, code block or
   * formula to copy it. Off while the text is still being written. Nothing
   * around a selectable body may take its long press.
   */
  selectable?: boolean;
}) {
  const { colors, fonts, radii, scheme } = useTheme();
  const { save } = useSaveFile();
  const { t } = useTranslation();

  const formulas = math && variant !== "thinking";
  // A reply (or any body marked selectable) can be selected once it is no
  // longer streaming; chat replies draw their Rich Blocks.
  const selects = (selectable || variant === "reply") && !streaming;
  // Hard-wrapped prose gets its copy button in chat replies only; thinking,
  // documents and agent transcripts keep their fenced code.
  const proseCopy = variant === "reply" && !streaming;
  const drawsRichBlocks = richBlocks && (variant === "body" || variant === "reply");
  const shown = streaming && formulas ? holdTrailingDollar(text) : text;
  const markdown = useMemo(() => {
    const resolved = separateFileLinks(
      sourceLookup ? applyCitationsToMarkdown(shown, sourceLookup) : shown,
    );
    // Reasoning keeps its quotes and tables as written, and a cell holds neither.
    return variant === "thinking" || variant === "cell"
      ? resolved
      : tableBlocks(calloutBlocks(resolved));
  }, [shown, sourceLookup, variant]);
  const markdownStyle = useMemo(
    () => buildStyle({ colors, fonts, radii, variant, dark: scheme === "dark" }),
    [colors, fonts, radii, variant, scheme],
  );

  const onLinkPress = useCallback(
    ({ url }: LinkPressEvent) => {
      const name = codeFileLinkName(url);
      if (name !== null) {
        // A link to a run's file saves it; a name no run returned does nothing.
        const file = codeFiles.get(name.toLowerCase());
        if (file) void save(file);
        return;
      }
      Linking.openURL(linkTarget(url)).catch(() => {});
    },
    [codeFiles, save],
  );

  // An image, or a line that is only a link, naming a run's file shows the
  // file. A name no run returned keeps its text.
  const paragraph = markdownStyle.paragraph;
  const missingStyle = useMemo(
    () => ({
      color: paragraph?.color,
      fontFamily: paragraph?.fontFamily,
      fontSize: paragraph?.fontSize,
      lineHeight: paragraph?.lineHeight,
    }),
    [paragraph],
  );
  const renderers = useMemo<MarkdownRenderers>(() => {
    const fileBlock = (url: string, label: string) => {
      const name = codeFileLinkName(url);
      if (name === null) return undefined;
      const file = codeFiles.get(name.toLowerCase());
      if (file) return <CodeExecutionFiles files={[file]} large />;
      return label ? <Text style={missingStyle}>{label}</Text> : undefined;
    };
    return {
      image: ({ url, altText }) => fileBlock(url, altText),
      link: ({ url, label }) => fileBlock(url, label),
      // An alert is drawn as a callout. Rich Blocks answer a chat message, so
      // thinking, documents and agent transcripts keep their fenced code. A
      // block we cannot read also keeps the native code block.
      code: (block: MarkdownCodeBlock) => {
        // Reasoning keeps its tables as written, and a cell holds none; a table
        // still being written is drawn once its block is complete.
        const table =
          block.isComplete && variant !== "thinking" && variant !== "cell"
            ? readTable(block.language, block.code)
            : null;
        if (table) return <TableBlock table={table} codeFiles={codeFiles} />;
        const kind = calloutKind(block.language);
        if (kind) return <CalloutBlock kind={kind} body={block.code} />;
        if (drawsRichBlocks) {
          const rich = readRichBlock(block.language, block.code, block.isComplete);
          if (rich) return <RichBlock block={rich} />;
        }
        if (!proseCopy) return undefined;
        const prose = block.isComplete ? proseCopyText(block.code, block.language) : null;
        return prose === null ? undefined : (
          <ProseCodeBlock code={block.code} language={block.language} prose={prose} />
        );
      },
    };
  }, [codeFiles, missingStyle, drawsRichBlocks, proseCopy, variant]);

  // An image inside a sentence, a table or a nested list is drawn natively,
  // so it needs the authed URL of the file it names. A paragraph that holds
  // only the image is replaced above. The cookie is read inside the resolver
  // because it runs once per image, possibly before the session has loaded.
  const resolveImageSource = useCallback(
    async ({ url }: { url: string }) => {
      const name = codeFileLinkName(url);
      const file = name === null ? undefined : codeFiles.get(name.toLowerCase());
      if (!file) return undefined;
      return {
        uri: `${getApiBase()}${file.url}`,
        headers: { Cookie: await getAuthCookie() },
      };
    },
    [codeFiles],
  );

  // The labels of the selection menu and of the menu a held block opens. The
  // selection menu leaves out the Markdown copy: it would carry the citation
  // scheme of a cited source's link.
  const selectionMenuConfig = useMemo<TextSelectionMenuConfig>(
    () => ({
      copy: { label: t("common.actions.copy") },
      copyAsMarkdown: { enabled: false, label: t("common.markdown.copyAsMarkdown") },
      copyImageUrl: { enabled: false },
    }),
    [t],
  );

  return (
    <EnrichedMarkdownText
      markdown={markdown}
      markdownStyle={markdownStyle}
      flavor="github"
      md4cFlags={formulas ? MD4C_FLAGS : MD4C_FLAGS_NO_MATH}
      selectable={selects}
      selectionMenuConfig={selectionMenuConfig}
      enableBlockContextMenu={selects}
      enableLinkPreview={false}
      enableTaskListItemToggle={false}
      streamingAnimation={streaming}
      streamingConfig={STREAMING}
      onLinkPress={onLinkPress}
      resolveImageSource={resolveImageSource}
      renderers={renderers}
    />
  );
});

function ProseCodeBlock({ code, language, prose }: {
  code: string;
  language: string;
  prose: string;
}) {
  const { t } = useTranslation();
  const { colors, fonts } = useTheme();
  const markdown = useMemo(() => fenceCode(code, language), [code, language]);
  return (
    <View>
      <MarkdownBody text={markdown} />
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          void Clipboard.setStringAsync(prose)
            .then((success) => {
              if (success) toastSuccess(t("common.states.copied"));
              else toastError(t("common.errors.generic"));
            })
            .catch((error) => toastError(t("common.errors.generic"), error));
        }}
        style={styles.proseCopy}
      >
        <Text style={{ color: colors.primary, fontFamily: fonts.sansMedium }}>
          {t("chat.mobile.messages.copyAsProse")}
        </Text>
      </Pressable>
    </View>
  );
}

/** Accent, tint and title colours of an alert, for each scheme. */
const CALLOUT_STYLE: Record<
  CalloutKind,
  { icon: keyof typeof Ionicons.glyphMap; bar: string; light: string; dark: string }
> = {
  note: { icon: "information-circle-outline", bar: "#3B82F6", light: "#1D4ED8", dark: "#93C5FD" },
  tip: { icon: "bulb-outline", bar: "#22C55E", light: "#15803D", dark: "#86EFAC" },
  important: { icon: "alert-circle-outline", bar: "#A855F7", light: "#7E22CE", dark: "#D8B4FE" },
  warning: { icon: "warning-outline", bar: "#F59E0B", light: "#B45309", dark: "#FCD34D" },
  caution: { icon: "close-circle-outline", bar: "#EF4444", light: "#B91C1C", dark: "#FCA5A5" },
};

/**
 * An alert from a reply: a coloured bar and tint, the kind's icon and
 * translated name, and the body drawn as Markdown.
 */
function CalloutBlock({ kind, body }: { kind: CalloutKind; body: string }) {
  const { t } = useTranslation();
  const { fonts, radii, scheme } = useTheme();
  const style = CALLOUT_STYLE[kind];
  const title = scheme === "dark" ? style.dark : style.light;
  const name = t(`common.markdown.callouts.${kind}`);
  return (
    <View
      accessible
      accessibilityLabel={name}
      style={[
        styles.callout,
        { borderLeftColor: style.bar, backgroundColor: `${style.bar}1F`, borderRadius: radii.sm },
      ]}
    >
      <View style={styles.calloutHeading}>
        <Ionicons name={style.icon} size={18} color={title} />
        <Text style={{ color: title, fontFamily: fonts.sansSemiBold, fontSize: 15 }}>{name}</Text>
      </View>
      <MarkdownBody text={body} />
    </View>
  );
}

const styles = StyleSheet.create({
  proseCopy: { alignSelf: "flex-start", justifyContent: "center", minHeight: 44 },
  callout: { borderLeftWidth: 4, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 2, marginVertical: 6 },
  calloutHeading: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
});

/** A reply's table; a cell that holds Markdown is drawn by the Markdown view itself. */
function TableBlock({ table, codeFiles }: {
  table: ParsedTable;
  codeFiles: ReadonlyMap<string, CodeExecutionFile>;
}) {
  return (
    <MarkdownTable
      table={table}
      renderCell={(text) => (
        <MarkdownBody text={text} variant="cell" math={false} codeFiles={codeFiles} />
      )}
    />
  );
}

function buildStyle({
  colors,
  fonts,
  radii,
  variant,
  dark,
}: {
  colors: ReturnType<typeof useTheme>["colors"];
  fonts: ReturnType<typeof useTheme>["fonts"];
  radii: ReturnType<typeof useTheme>["radii"];
  variant: Variant;
  dark: boolean;
}): MarkdownStyle {
  const thinking = variant === "thinking";
  const cell = variant === "cell";
  const color = thinking ? colors.mutedForeground : colors.foreground;
  const fontSize = thinking ? 13 : cell ? 14 : 16;
  const lineHeight = thinking ? 20 : cell ? 20 : 24;
  const text = { color, fontFamily: fonts.sansRegular, fontSize, lineHeight };
  const heading = (
    size: number,
    line: number,
    marginTop: number,
    marginBottom: number,
    fontFamily = fonts.sansSemiBold,
  ) => ({
    color: colors.foreground,
    fontFamily,
    // The family is already the weight; adding bold would synthesize a second one.
    fontWeight: "normal",
    fontSize: size,
    lineHeight: line,
    marginTop,
    marginBottom,
  });
  return {
    paragraph: { ...text, marginTop: 0, marginBottom: cell ? 0 : thinking ? 10 : 12 },
    // Steps clear enough to tell a section from a paragraph at a glance.
    // Reasoning keeps its compact headings.
    h1: thinking ? heading(22, 28, 12, 8) : heading(25, 31, 22, 10),
    h2: thinking ? heading(19, 26, 12, 6) : heading(21, 28, 20, 8),
    h3: thinking ? heading(17, 24, 10, 4) : heading(18, 25, 16, 6),
    h4: thinking ? heading(16, 22, 8, 4) : heading(16, 22, 12, 4),
    h5: heading(15, 22, 8, 2, fonts.sansMedium),
    h6: { ...heading(14, 20, 8, 2, fonts.sansMedium), color: colors.mutedForeground },
    strong: { fontFamily: fonts.sansSemiBold, fontWeight: "normal" },
    em: { fontStyle: "italic" },
    link: { color: colors.primary, underline: true },
    linkVariants: {
      [`^${CITATION_SCHEME}`]: {
        color: colors.accentForeground,
        backgroundColor: colors.accent,
        fontFamily: fonts.sansMedium,
        underline: false,
        pill: { borderRadius: radii.pill, paddingHorizontal: 6, paddingVertical: 1 },
      },
    },
    list: {
      ...text,
      bulletColor: color,
      markerColor: color,
      marginTop: thinking ? 4 : 6,
      marginBottom: thinking ? 4 : 8,
      itemSpacing: thinking ? 4 : 8,
    },
    taskList: {
      checkedColor: colors.primary,
      borderColor: colors.mutedForeground,
      checkmarkColor: colors.primaryForeground,
      checkedTextColor: color,
      checkedStrikethrough: false,
    },
    blockquote: {
      ...text,
      backgroundColor: colors.muted,
      borderColor: colors.mutedForeground,
      borderWidth: 3,
      borderRadius: radii.sm,
      padding: 8,
      marginTop: 6,
      marginBottom: 6,
    },
    code: {
      fontFamily: fonts.mono,
      fontSize: fontSize - 1,
      color: colors.foreground,
      backgroundColor: colors.muted,
      borderColor: colors.muted,
    },
    codeBlock: {
      fontFamily: fonts.mono,
      fontSize: 13,
      lineHeight: 19,
      color: colors.foreground,
      backgroundColor: colors.muted,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: radii.md,
      padding: 12,
      marginTop: 6,
      marginBottom: 6,
      syntaxColors: dark ? DARK_SYNTAX : LIGHT_SYNTAX,
    },
    table: {
      ...text,
      fontSize: fontSize - 1,
      headerFontFamily: fonts.sansSemiBold,
      headerBackgroundColor: colors.accent,
      headerTextColor: colors.accentForeground,
      rowEvenBackgroundColor: colors.background,
      // In light themes the card and page have the same background.
      rowOddBackgroundColor: dark ? colors.card : colors.muted,
      borderColor: colors.input,
      borderWidth: 1,
      borderRadius: radii.sm,
      cellPaddingHorizontal: 10,
      cellPaddingVertical: 6,
    },
    thematicBreak: { color: colors.input, height: 1, marginTop: 12, marginBottom: 12 },
    // A formula takes the text's colour and sits on the bubble, with no panel of its own.
    math: {
      color,
      fontSize: fontSize + 2,
      backgroundColor: "transparent",
      padding: 0,
      marginTop: 6,
      marginBottom: 16,
      textAlign: "center",
    },
    inlineMath: { color },
  };
}

const DARK_SYNTAX = {
  comment: "#7c7c7c",
  punctuation: "#c5c8c6",
  property: "#96cbfe",
  keyword: "#96cbfe",
  tag: "#96cbfe",
  type: "#ffffb6",
  constant: "#99cc99",
  number: "#ff73fd",
  attribute: "#a8ff60",
  string: "#a8ff60",
  variable: "#c6c5fe",
  operator: "#ededed",
  function: "#dad085",
};

const LIGHT_SYNTAX = {
  comment: "#008000",
  punctuation: "#393a34",
  property: "#36acaa",
  tag: "#36acaa",
  number: "#36acaa",
  constant: "#36acaa",
  attribute: "#e3116c",
  string: "#e3116c",
  operator: "#393a34",
  variable: "#36acaa",
  keyword: "#00a4db",
  function: "#d73a49",
  type: "#d73a49",
};
