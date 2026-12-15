import { code } from "@streamdown/code";
import { math } from "@streamdown/math";
import { cjk } from "@streamdown/cjk";
import { defaultRemarkPlugins } from "streamdown";
import { MermaidBlock } from "@/components/chat/MermaidBlock";
import { CodePreviewBlock } from "@/components/chat/CodePreviewBlock";
import {
  CompareBlock,
  StatsBlock,
  StepsBlock,
  ThresholdBlock,
  VerdictBlock,
} from "@/components/chat/rich-blocks/RichBlocks";
import { remarkMathDelimiters } from "./math-delimiters";

export const STREAMDOWN_PLUGINS = {
  code,
  math,
  cjk,
  renderers: [{ language: "mermaid", component: MermaidBlock }],
};

// Generated pages belong in message bodies, not reasoning or tool details.
// Rich Blocks (apps/web/lib/rich-blocks/schema.ts) are chat-only for the same
// reason: they answer "the user turned on Interactive UI for this message",
// which only applies to a reply, not a tool's own output.
export const MESSAGE_MARKDOWN_PLUGINS = {
  ...STREAMDOWN_PLUGINS,
  renderers: [
    ...STREAMDOWN_PLUGINS.renderers,
    { language: ["svg", "html"], component: CodePreviewBlock },
    { language: "verdict", component: VerdictBlock },
    { language: "stats", component: StatsBlock },
    { language: "compare", component: CompareBlock },
    { language: "threshold", component: ThresholdBlock },
    { language: "steps", component: StepsBlock },
  ],
};

export const STREAMDOWN_DEFAULT_REMARK_PLUGINS =
  Object.values(defaultRemarkPlugins);

// A model's replies and documents, and an agent's replies and plans. Models
// write math as `$...$`, `\(...\)` and `\[...\]`. Thinking text, the rest of an
// agent transcript and files stay on the defaults: there a dollar is far more
// often shorthand for a price ("2.5 CFM/$") or a shell variable than the edge
// of a formula.
export const MODEL_TEXT_REMARK_PLUGINS = [
  ...STREAMDOWN_DEFAULT_REMARK_PLUGINS,
  remarkMathDelimiters,
];
