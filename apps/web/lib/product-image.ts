import "server-only";
import { remark } from "remark";
import { visit } from "unist-util-visit";
import { fetchUrl, MAX_LENGTH, type FetchTextResult } from "@yoloyash/web-basics";
import type { ProductImage } from "@overtchat/shared";
import { assertFetchedImageContent, isUsableImageUrl } from "./image-content";

const markdown = remark();
const DECORATION = /\b(logo|icon|favicon|placeholder|pixel|spacer|sprite)\b/;
const VARIANT = /^(pro|max|ultra|plus|mini|lite)\b/;

// Match "WH-1000XM5" and "WH1000XM5", but not "WH-1000XM50".
function words(value: string): string {
  const normalized = value.normalize("NFKC").toLowerCase().replaceAll("+", " plus ");
  return normalized.match(/\p{L}+|\p{N}+/gu)?.join(" ") ?? "";
}

function candidates(page: FetchTextResult, product: string): ProductImage[] {
  const model = words(product);
  if (!model || !page.content.includes("![")) return [];
  const found = new Map<string, ProductImage>();
  visit(markdown.parse(page.content), "image", (image) => {
    if (!image.url || !URL.canParse(image.url, page.url)) return;
    const url = new URL(image.url, page.url);
    if (url.protocol !== "https:" || url.href.length > 2048 || !isUsableImageUrl(url.href)) return;
    const alt = image.alt?.trim() ?? "";
    let file = url.pathname.split("/").at(-1) ?? "";
    try {
      file = decodeURIComponent(file);
    } catch {
      // The alt text can still identify a picture with a malformed filename.
    }
    const labels = [words(alt), words(file)];
    if (labels.some((label) => DECORATION.test(label))) return;
    // A filename matching the base model must not override "Pro" in the alt.
    const suffixes = labels.flatMap((label) => ` ${label} `.split(` ${model} `).slice(1));
    if (!suffixes.length || suffixes.some((suffix) => VARIANT.test(suffix))) return;
    if (!found.has(url.href)) found.set(url.href, { url: url.href, alt: alt.slice(0, 160) });
  });
  return [...found.values()].slice(0, 2);
}

/** Photos are optional. Bound the whole lookup and never send image bytes to the model. */
export async function findProductImage(
  source: string | FetchTextResult,
  product: string,
  signal?: AbortSignal,
): Promise<ProductImage | undefined> {
  const timeout = AbortSignal.timeout(5_000);
  const budget = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const page = typeof source === "string"
      ? await fetchUrl({ url: source, maxLength: MAX_LENGTH, signal: budget })
      : source;
    if (page.kind !== "text") return;
    for (const candidate of candidates(page, product)) {
      try {
        const image = await fetchUrl({ url: candidate.url, signal: budget });
        if (image.kind !== "image" || !image.url.startsWith("https:") || !isUsableImageUrl(image.url)) continue;
        assertFetchedImageContent(image.data, image.contentType);
        return candidate;
      } catch {
        // A broken or blocked image need not hide the next one.
        budget.throwIfAborted();
      }
    }
  } catch {
    // Keep the original result on lookup failure, but respect Stop.
    signal?.throwIfAborted();
  }
}
