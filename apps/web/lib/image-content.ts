// Hosts that only serve stand-in pictures, and the reserved example domains.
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

const IMAGE_SIGNATURES = {
  "image/gif": [
    Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]),
    Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]),
  ],
  "image/jpeg": [Uint8Array.from([0xff, 0xd8, 0xff])],
  "image/png": [
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  ],
  "image/webp": [Uint8Array.from([0x52, 0x49, 0x46, 0x46])],
} as const;

type SupportedImageMediaType = keyof typeof IMAGE_SIGNATURES;

export function assertFetchedImageContent(
  data: Uint8Array,
  mediaType: string,
): asserts mediaType is SupportedImageMediaType {
  if (!isSupportedImageMediaType(mediaType)) {
    throw new Error(`Unsupported fetched image type: ${mediaType || "unknown"}.`);
  }

  const matches = IMAGE_SIGNATURES[mediaType].some((signature) =>
    hasPrefix(data, signature),
  );
  const validWebp =
    mediaType !== "image/webp" ||
    (matches &&
      data.byteLength >= 12 &&
      String.fromCharCode(...data.slice(8, 12)) === "WEBP");
  if (!matches || !validWebp) {
    throw new Error(`Fetched image bytes do not match ${mediaType}.`);
  }
}

function isSupportedImageMediaType(
  mediaType: string,
): mediaType is SupportedImageMediaType {
  return Object.hasOwn(IMAGE_SIGNATURES, mediaType);
}

function hasPrefix(data: Uint8Array, prefix: Uint8Array): boolean {
  return (
    data.byteLength >= prefix.byteLength &&
    prefix.every((byte, index) => data[index] === byte)
  );
}
