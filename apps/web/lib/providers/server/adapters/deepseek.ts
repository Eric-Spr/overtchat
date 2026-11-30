import "server-only";
import {
  applyDeepSeekReasoningBody,
  applyDeepSeekReasoningOptions,
} from "@/lib/providers/server/adapters/cloud-reasoning";
import { listOpenAIModels } from "@/lib/providers/server/http";
import { createOpenAICompatibleChatModel } from "@/lib/providers/server/transports";
import type { ProviderAdapter } from "@/lib/providers/server/types";
import type { ChatReasoningLevel } from "@overtchat/shared";

export const deepSeekAdapter: ProviderAdapter = {
  id: "deepseek",
  acceptsReasoningLevel: true,
  createLanguageModel(config) {
    return {
      model: createOpenAICompatibleChatModel({
        providerName: "deepseek",
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        headers: config.headers,
        model: config.model,
        supportsImageInput: config.supportsImageInput,
        transformRequestBody: (body) =>
          prepareDeepSeekRequest(body, config.reasoningLevel),
      }),
      providerOptionsKey: "deepseek",
      transformProviderOptions: (options) =>
        applyDeepSeekReasoningOptions(options, config.reasoningLevel),
    };
  },
  listModels(connection) {
    return listOpenAIModels(
        connection.baseUrl,
        connection.apiKey,
        connection.headers,
      );
  },
};

/** DeepSeek defaults to thinking mode, which rejects forced tool choice. */
export function prepareDeepSeekRequest(
  body: Record<string, unknown>,
  reasoningLevel?: ChatReasoningLevel,
): Record<string, unknown> {
  const withReasoning = withDeepSeekReasoningContent(
    applyDeepSeekReasoningBody(body, reasoningLevel),
  );
  if (withReasoning.tool_choice !== "required") return withReasoning;
  const thinking = withReasoning.thinking;
  if (isThinkingDisabled(thinking)) {
    return withReasoning;
  }
  const { tool_choice: _unsupported, ...compatible } = withReasoning;
  void _unsupported;
  return compatible;
}

function isThinkingDisabled(thinking: unknown): boolean {
  return (
    Boolean(thinking) &&
    typeof thinking === "object" &&
    !Array.isArray(thinking) &&
    (thinking as Record<string, unknown>).type === "disabled"
  );
}

/**
 * In thinking mode, DeepSeek rejects a tool-calling conversation unless every
 * assistant message carries `reasoning_content` (empty string is fine, a
 * missing or null field is not). The AI SDK only sets that field on messages
 * whose reasoning text is non-empty, so an assistant turn that called a tool
 * without first reasoning out loud left the field off and broke the next
 * request. See https://api-docs.deepseek.com/guides/thinking_mode#tool-calls.
 */
function withDeepSeekReasoningContent(
  body: Record<string, unknown>,
): Record<string, unknown> {
  if (isThinkingDisabled(body.thinking)) return body;
  if (!Array.isArray(body.tools) || body.tools.length === 0) return body;
  const messages = body.messages;
  if (!Array.isArray(messages)) return body;
  let changed = false;
  const patched = messages.map((message) => {
    if (
      !message ||
      typeof message !== "object" ||
      (message as Record<string, unknown>).role !== "assistant"
    ) {
      return message;
    }
    const assistant = message as Record<string, unknown>;
    const hasToolCalls =
      Array.isArray(assistant.tool_calls) && assistant.tool_calls.length > 0;
    if (!hasToolCalls || typeof assistant.reasoning_content === "string") {
      return message;
    }
    changed = true;
    return { ...assistant, reasoning_content: "" };
  });
  return changed ? { ...body, messages: patched } : body;
}
