import { tool } from "ai";
import { z } from "zod";
import type { FetchedImage, FetchedUrl } from "@overtchat/shared";

const FETCH_TEXT_SOURCES =
  "pages, PDFs, text files, Reddit posts with comments, X posts, and YouTube videos as transcripts";
const productModel = z.string().trim().min(1).max(160).optional().describe(
  "For a product photo, give one precise model code (e.g. WH-1000XM5) or model name including variant. Looks for a matching productImage. Omit for other requests.",
);

export interface WebToolOptions {
  userId: string;
  supportsImageInput: boolean;
}

export function createWebTools({
  userId,
  supportsImageInput,
}: WebToolOptions) {
  return Object.freeze({
    web_search: tool({
      description:
        "Search the web. Returns sources to cite. Set product for a specific model to also check the first two pages for a productImage.",
      inputSchema: z.object({
        query: z.string(),
        limit: z.number().int().min(1).max(10).default(5),
        product: productModel,
      }),
      execute: async ({ query, limit, product }, { abortSignal }) => {
        const { searchWeb } = await import("./web");
        return searchWeb(query, limit, abortSignal, product);
      },
    }),

    fetch_url: tool<
      { url: string; startIndex?: number; product?: string },
      FetchedUrl,
      Record<string, never>
    >({
      description:
        supportsImageInput
          ? `Fetch a provided or discovered URL. Returns a chunk of readable text from ${FETCH_TEXT_SOURCES}, or an image for visual inspection. When a text result has truncated=true, call again with the same URL and startIndex equal to nextStartIndex.`
          : `Fetch a provided or discovered URL as a chunk of readable text from ${FETCH_TEXT_SOURCES}. When a result has truncated=true, call again with the same URL and startIndex equal to nextStartIndex. You cannot inspect images, but can embed productImage.url from a page.`,
      inputSchema: z.object({
        url: z.string().url(),
        product: productModel,
        startIndex: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe(
            "Character offset returned as nextStartIndex by a prior fetch",
          ),
      }),
      execute: async ({ url, startIndex, product }, { abortSignal }) => {
        const { fetchReadable } = await import("./web");
        const result = await fetchReadable(url, {
          startIndex,
          product,
          signal: abortSignal,
        });
        if (result.kind === "text") return result;
        if (!supportsImageInput) {
          throw new Error("The selected model does not support image input.");
        }

        const { storeFetchedImage } = await import("@/lib/db/uploads");
        const filename = imageFilename(result.url, result.contentType);
        const { uploadUrl } = await storeFetchedImage({
          userId,
          filename,
          mediaType: result.contentType,
          data: result.data,
        });
        return {
          kind: "image" as const,
          url: result.url,
          uploadUrl,
          filename,
          contentType: result.contentType,
          byteLength: result.byteLength,
        } satisfies FetchedImage;
      },
      toModelOutput: async ({ output }) => {
        if (!isFetchedImage(output)) {
          return {
            type: "json",
            value: {
              kind: output.kind ?? "text",
              url: output.url,
              title: output.title,
              productImage: output.productImage,
              content: output.content,
              wordCount: output.wordCount,
              contentType: output.contentType,
              extractor: output.extractor,
              startIndex: output.startIndex,
              returnedChars: output.returnedChars,
              totalChars: output.totalChars,
              truncated: output.truncated,
              nextStartIndex: output.nextStartIndex,
              fallbackReason: output.fallbackReason,
              pageCount: output.pageCount,
              metadata: output.metadata,
              links: output.links,
            },
          };
        }
        if (!supportsImageInput) {
          return {
            type: "error-text",
            value: "The selected model does not support image input.",
          };
        }

        const { readFetchedImage } = await import("@/lib/db/uploads");
        const stored = await readFetchedImage(output.uploadUrl, userId);
        if (!stored) {
          return {
            type: "error-text",
            value: "The fetched image is no longer available.",
          };
        }
        return {
          type: "content",
          value: [
            {
              type: "text",
              text: `Image fetched from ${output.url}. Inspect the attached image.`,
            },
            {
              type: "file",
              mediaType: stored.mediaType,
              filename: stored.filename,
              data: { type: "data", data: stored.data },
            },
          ],
        };
      },
    }),
  });
}

export type WebTools = ReturnType<typeof createWebTools>;

/** Exhaustive native-tool names in deterministic provider order. */
export const CHAT_TOOL_ORDER = Object.freeze([
  "web_search",
  "fetch_url",
] as const);

/** Tools available when the user explicitly requests Search for one message. */
export const WEB_TOOL_NAMES = CHAT_TOOL_ORDER;

function isFetchedImage(value: unknown): value is FetchedImage {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const image = value as Partial<FetchedImage>;
  return (
    image.kind === "image" &&
    typeof image.url === "string" &&
    typeof image.uploadUrl === "string" &&
    typeof image.filename === "string" &&
    typeof image.contentType === "string" &&
    typeof image.byteLength === "number"
  );
}

function imageFilename(url: string, contentType: string): string {
  let basename = "";
  try {
    const encoded = new URL(url).pathname.split("/").filter(Boolean).at(-1);
    basename = encoded ? decodeURIComponent(encoded) : "";
  } catch {
    // The URL was already validated by Web Basics; use a stable fallback if
    // its final pathname still cannot be represented as a filename.
  }
  const sanitized = basename
    .replace(/[\u0000-\u001f\u007f/\\]/g, "_")
    .trim()
    .slice(0, 180);
  if (sanitized) return sanitized;

  const extension =
    contentType === "image/png"
      ? "png"
      : contentType === "image/webp"
        ? "webp"
        : contentType === "image/gif"
          ? "gif"
          : "jpg";
  return `fetched-image.${extension}`;
}

/**
 * Stable output-format instruction. It stays in the system prefix whenever
 * the selected model supports tools, including one-shot Search requests.
 */
export const WEB_SEARCH_CITATION_PROMPT =
  `Web search:
Use web tools for current or changing facts, requests for web research, and to find direct links and product photos. Respect requests not to browse. Cite every non-obvious factual claim derived from web_search results.

For physical product recommendations, overviews and comparisons, look up each shortlisted model unless asked otherwise. Use web_search with product set to the model code to find its official page and photo. For prices, buying or availability, also find a direct retailer offer in the requested market. Use fetch_url with product for a known page; if a photo is missing, try one other relevant page.
Embed productImage.url even without vision if the source and alt text match the exact variant. Never substitute a page URL, logo, generated picture or guessed URL. If no photo matches, keep the direct links.

Citation format:
Use these literal escape sequences exactly: \\ue202 before each citation anchor, \\ue200 and \\ue201 around a citation group, and \\ue203 and \\ue204 around highlighted cited text.

An anchor is \\ue202turnNsearchI, where N is the zero-based web_search call in the current response and I is the zero-based result index within that call. Replace N and I with digits; do not output braces.

Examples:
- Single: "Statement.\\ue202turn0search0"
- Multiple: "Statement.\\ue202turn0search0\\ue202turn0search1"
- Group: "Statement. \\ue200\\ue202turn0search0\\ue202turn0search1\\ue201"
- Highlight: "\\ue203Cited text.\\ue204\\ue202turn0search0"
- Fourth result from the second search: "Statement.\\ue202turn1search3"

Place anchors after punctuation. Use only these anchors for citations. Separately, link destinations the reader can visit as [name](URL) in the reply itself. A citation does not replace a direct link.

Anchors render only in your reply text. Never write them in tool inputs such as documents, emails or code. There, cite a source by its URL, as a Markdown link where Markdown is rendered.`;
