import { afterEach, describe, expect, it, vi } from "vitest";
import { webSearchResults } from "@overtchat/shared";
import { createWebTools } from "./tools";

const mocks = vi.hoisted(() => ({
  getCapability: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/serverCapabilities", () => ({
  getServerCapability: mocks.getCapability,
}));

import { fetchFailure, fetchReadable, searchWeb } from "./web";

describe("configured web search provider", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("keeps bundled search on the internal SearXNG service", async () => {
    mocks.getCapability.mockReturnValue({ provider: "bundled" });
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        results: [
          { url: "https://example.com", title: "Example", content: "Result" },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(searchWeb("hello", 1)).resolves.toEqual({
      provider: "searxng",
      sources: [
        { url: "https://example.com/", title: "Example", snippet: "Result" },
      ],
    });
    const url = new URL(fetchMock.mock.calls[0]?.[0] as string);
    expect(url.origin).toBe("http://searxng:8080");
    expect(url.searchParams.get("q")).toBe("hello");
  });

  it("uses the configured external SearXNG service", async () => {
    mocks.getCapability.mockReturnValue({
      provider: "searxng",
      baseUrl: "https://search.example.com/base",
      apiKey: "retained-inactive-brave-key",
    });
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        results: [
          {
            url: "https://example.com/external",
            title: "External result",
            content: "External SearXNG answered",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(searchWeb("external query")).resolves.toMatchObject({
      provider: "searxng",
      sources: [{ url: "https://example.com/external" }],
    });

    const url = new URL(fetchMock.mock.calls[0]?.[0] as string);
    expect(url.origin).toBe("https://search.example.com");
    expect(url.pathname).toBe("/search");
    expect(url.searchParams.get("q")).toBe("external query");
  });

  it("uses Brave Search with the stored subscription token", async () => {
    mocks.getCapability.mockReturnValue({
      provider: "brave",
      apiKey: "brave-key",
      bundledInstalled: false,
    });
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        web: {
          results: [
            {
              url: "https://example.com/brave",
              title: "Brave result",
              description: "Description",
            },
          ],
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(searchWeb("query", 3)).resolves.toEqual({
      provider: "brave",
      authMode: "api_key",
      sources: [
        {
          url: "https://example.com/brave",
          title: "Brave result",
          snippet: "Description",
        },
      ],
    });

    const [rawUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URL(rawUrl).hostname).toBe("api.search.brave.com");
    expect(init.headers).toMatchObject({
      "X-Subscription-Token": "brave-key",
    });
  });

  it("fails clearly when Brave has no API key", async () => {
    mocks.getCapability.mockReturnValue({
      provider: "brave",
      apiKey: null,
    });
    await expect(searchWeb("query")).rejects.toThrow(
      "Brave Search API key is not configured",
    );
  });

  it("uses Keenable's keyless endpoint when no Keenable key is stored", async () => {
    mocks.getCapability.mockReturnValue({
      provider: "keenable",
      apiKey: null,
      bundledInstalled: false,
    });
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        results: [
          {
            url: "https://example.com/keenable",
            title: "Keenable result",
            description: "",
            snippet: "Snippet text",
            published_at: "2026-11-01T00:00:00Z",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(searchWeb("query", 3)).resolves.toEqual({
      provider: "keenable",
      authMode: "keyless",
      sources: [
        {
          url: "https://example.com/keenable",
          title: "Keenable result",
          snippet: "Snippet text",
          publishedDate: "2026-11-01T00:00:00Z",
        },
      ],
    });

    const [rawUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(rawUrl).toBe("https://api.keenable.ai/v1/search/public");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Keenable-Title": "OvertChat",
    });
    expect(init.headers).not.toHaveProperty("X-API-Key");
    expect(JSON.parse(String(init.body))).toEqual({
      query: "query",
      max_results: 3,
      moderation: "moderate",
    });
  });

  it("sends a stored Keenable key to the keyed endpoint", async () => {
    mocks.getCapability.mockReturnValue({
      provider: "keenable",
      apiKey: "keen_test",
      bundledInstalled: false,
    });
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        results: [{ url: "https://example.com/k", title: "K", snippet: "S" }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(searchWeb("query", 1)).resolves.toMatchObject({
      provider: "keenable",
      authMode: "api_key",
    });
    const [rawUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(rawUrl).toBe("https://api.keenable.ai/v1/search");
    expect(init.headers).toMatchObject({ "X-API-Key": "keen_test" });
  });

  it("never sends a key left over from another provider to Keenable", async () => {
    mocks.getCapability.mockReturnValue({
      provider: "keenable",
      apiKey: "retained-inactive-brave-key",
      bundledInstalled: false,
    });
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        results: [{ url: "https://example.com/k", title: "K", snippet: "S" }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await searchWeb("query", 1);
    const [rawUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(rawUrl).toBe("https://api.keenable.ai/v1/search/public");
    expect(JSON.stringify(init.headers)).not.toContain(
      "retained-inactive-brave-key",
    );
  });

  it("falls back from Keenable to configured SearXNG", async () => {
    mocks.getCapability.mockReturnValue({
      provider: "keenable",
      apiKey: null,
      bundledInstalled: true,
    });
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.hostname === "api.keenable.ai") {
        return Response.json({ error: "forbidden" }, { status: 403 });
      }
      return Response.json({
        results: [
          {
            url: "https://example.com/searxng-fallback",
            title: "SearXNG fallback",
            content: "Fallback after Keenable",
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(searchWeb("keenable fallback query", 1)).resolves.toEqual({
      provider: "searxng",
      sources: [
        {
          url: "https://example.com/searxng-fallback",
          title: "SearXNG fallback",
          snippet: "Fallback after Keenable",
        },
      ],
    });
    expect(
      fetchMock.mock.calls.map(([input]) => new URL(String(input)).hostname),
    ).toEqual(["api.keenable.ai", "searxng"]);
  });

  it("switches between bundled SearXNG and keyless Keenable without a restart", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const keenable = new URL(String(input)).hostname === "api.keenable.ai";
      return Response.json({
        results: [
          keenable
            ? { url: "https://example.com/k", title: "K", snippet: "S" }
            : { url: "https://example.com/s", title: "S", content: "C" },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const bundled = { provider: "bundled", bundledInstalled: true };
    const keylessKeenable = {
      provider: "keenable",
      apiKey: null,
      bundledInstalled: true,
    };

    mocks.getCapability.mockReturnValue(bundled);
    await expect(searchWeb("switch one", 1)).resolves.toMatchObject({
      provider: "searxng",
    });
    mocks.getCapability.mockReturnValue(keylessKeenable);
    await expect(searchWeb("switch two", 1)).resolves.toMatchObject({
      provider: "keenable",
    });
    mocks.getCapability.mockReturnValue(bundled);
    await expect(searchWeb("switch three", 1)).resolves.toMatchObject({
      provider: "searxng",
    });
    expect(
      fetchMock.mock.calls.map(([input]) => new URL(String(input)).hostname),
    ).toEqual(["searxng", "api.keenable.ai", "searxng"]);
  });

  it("falls back from Brave to configured SearXNG", async () => {
    mocks.getCapability.mockReturnValue({
      provider: "brave",
      apiKey: "brave-key",
      bundledInstalled: true,
    });
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.hostname === "api.search.brave.com") {
        return Response.json(
          { error: "subscription unavailable" },
          { status: 401 },
        );
      }
      return Response.json({
        results: [
          {
            url: "https://example.com/searxng-fallback",
            title: "SearXNG fallback",
            content: "Private configured fallback worked",
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(searchWeb("brave fallback query", 1)).resolves.toEqual({
      provider: "searxng",
      sources: [
        {
          url: "https://example.com/searxng-fallback",
          title: "SearXNG fallback",
          snippet: "Private configured fallback worked",
        },
      ],
    });
    expect(
      fetchMock.mock.calls.map(([input]) => new URL(String(input)).hostname),
    ).toEqual(["api.search.brave.com", "searxng"]);
  });

  it("automatically falls back to the public chain", async () => {
    mocks.getCapability.mockReturnValue({ provider: "bundled" });
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.hostname === "searxng") {
        return Response.json({ error: "unavailable" }, { status: 503 });
      }
      if (url.hostname === "api.firecrawl.dev") {
        return Response.json({
          success: true,
          data: {
            web: [
              {
                url: "https://example.com/public-fallback",
                title: "Public fallback",
                description: "Firecrawl returned the first usable result",
              },
            ],
          },
        });
      }
      throw new Error(`Unexpected search provider: ${url.hostname}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(searchWeb("public fallback query", 1)).resolves.toEqual({
      provider: "firecrawl",
      authMode: "keyless",
      sources: [
        {
          url: "https://example.com/public-fallback",
          title: "Public fallback",
          snippet: "Firecrawl returned the first usable result",
        },
      ],
    });
    expect(
      fetchMock.mock.calls.map(([input]) => new URL(String(input)).hostname),
    ).toEqual(["searxng", "api.firecrawl.dev"]);
  });

  it("replaces the cached search client when the API key changes", async () => {
    mocks.getCapability.mockReturnValue({
      provider: "brave",
      apiKey: "first-key",
    });
    const fetchMock = vi.fn().mockImplementation(async () =>
      Response.json({
        web: {
          results: [
            { url: "https://example.com", title: "Example" },
          ],
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await searchWeb("first query");
    mocks.getCapability.mockReturnValue({
      provider: "brave",
      apiKey: "second-key",
    });
    await searchWeb("second query");

    expect(fetchMock.mock.calls[0]?.[1]?.headers).toMatchObject({
      "X-Subscription-Token": "first-key",
    });
    expect(fetchMock.mock.calls[1]?.[1]?.headers).toMatchObject({
      "X-Subscription-Token": "second-key",
    });
  });

  it("fails closed for an unsupported stored provider", async () => {
    mocks.getCapability.mockReturnValue({
      provider: "removed-provider",
    });
    await expect(searchWeb("query", 3)).rejects.toThrow(
      "configured web search provider is not supported",
    );
  });

  it("fails closed when server search is disabled", async () => {
    mocks.getCapability.mockReturnValue({ provider: "disabled" });
    await expect(searchWeb("query")).rejects.toThrow(
      "Web search is disabled on this server.",
    );
  });
});

describe("product pictures for text-only models", () => {
  const tools = createWebTools({ userId: "user", supportsImageInput: false });
  const options = { toolCallId: "call", messages: [], context: {} };
  const png = () => new Response(
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    { headers: { "content-type": "image/png" } },
  );
  const page = (images: string) => new Response(
    `<!doctype html><html><head><title>Arc 2</title></head><body><main>
      <h1>Arc 2</h1><p>Our new portable speaker for listening outdoors.</p>
      ${images}<p>See the full specifications below.</p></main></body></html>`,
    { headers: { "content-type": "text/html" } },
  );

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("keeps source order and direct links, attaching a checked photo only to its own result", async () => {
    mocks.getCapability.mockReturnValue({ provider: "bundled" });
    const maker = "https://1.1.1.1/products/arc-2";
    const shop = "https://1.1.1.1/shop/arc-2";
    const photo = "https://1.1.1.1/photos/blue.png?size=800";
    const results = [
      { url: maker, title: "Arc 2", content: "Official model page" },
      { url: shop, title: "Arc 2 in blue", content: "Offer" },
      { url: "https://1.1.1.1/reviews", title: "Review", content: "Test" },
    ];
    const fetchMock = vi.fn(async (url: string) => {
      if (new URL(url).hostname === "searxng") return Response.json({ results });
      if (url === maker) return page(`
        <img alt="Arc 2 logo" src="/logo.png">
        <img alt="Arc 20" src="/photos/arc20.png">
        <img alt="Arc 2 Pro" src="/photos/arc2.png">
        <img alt="Arc 2+" src="/photos/plus.png">
        <img alt="Arc 2" src="https://placehold.co/800">
        <img alt="Arc 2 blue" src="/photos/blue.png?size=800">
      `);
      if (url === photo) return png();
      return new Response(null, { status: 403 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const query = "Arc 2 Lautsprecher Hersteller";
    const plain = await searchWeb(query);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const result = await tools.web_search.execute!({ query, limit: 5, product: "Arc 2" }, options);
    if (!("sources" in result)) throw new Error("Expected a web search result");
    expect(webSearchResults(result)).toEqual(webSearchResults(plain));
    expect(result.sources[0]).toMatchObject({
      url: maker, productImage: { url: photo, alt: "Arc 2 blue" },
    });
    expect(result.sources.slice(1)).toEqual(plain.sources.slice(1));
    expect(plain.sources[0]).not.toHaveProperty("productImage");
    expect(fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith("https:")).sort())
      .toEqual([maker, shop, photo].sort());
  });

  it("checks a second photo after a broken one and sends its URL, not bytes, with a fetched page", async () => {
    const url = "https://1.1.1.1/store/arc2";
    const photo = "https://1.1.1.1/store/arc%202.png";
    const fetchMock = vi.fn(async (target: string) => {
      if (target === url) return page(`
        <img alt="Arc 2" src="missing.png">
        <img alt="Arc 2" src="missing.png">
        <img alt="Side view" src="arc%202.png">
        <img alt="Arc 2" src="extra.png">
      `);
      if (target === photo) return png();
      return new Response("Not an image", { headers: { "content-type": "image/png" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const input = { url, product: "Arc 2" };
    const output = await tools.fetch_url.execute!(input, options);
    if (!("url" in output)) throw new Error("Expected a fetched page");
    const converted = await tools.fetch_url.toModelOutput!({ toolCallId: "call", input, output });
    expect(converted).toMatchObject({
      type: "json",
      value: { url, productImage: { url: photo, alt: "Side view" } },
    });
    expect(JSON.stringify(converted)).not.toContain('"data":');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("keeps the page when no photo works, without following arbitrary links or code", async () => {
    const url = "https://1.1.1.1/products/arc-3";
    const fetchMock = vi.fn(async (target: string) => target === url
      ? new Response([
          "[Arc 3](https://1.1.1.1/more)",
          "`![Arc 3](/code.png)`",
          "![Arc 3](https://127.0.0.1/image.png)",
          "![Arc 3](/broken.png)",
          "![Arc 3](/extra.png)",
        ].join("\n\n"), { headers: { "content-type": "text/markdown" } })
      : new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const plain = await fetchReadable(url);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(fetchReadable(url, { product: "Arc 3" })).resolves.toEqual(plain);
    expect(fetchMock.mock.calls.map(([target]) => target)).toEqual([url, "https://1.1.1.1/broken.png"]);
  });

  it("propagates cancellation during a photo check", async () => {
    const url = "https://1.1.1.1/products/arc-4";
    const stop = new AbortController();
    vi.stubGlobal("fetch", vi.fn(async (target: string) => {
      if (target === url) return page('<img alt="Arc 4" src="/arc-4.png">');
      stop.abort();
      return png();
    }));
    await expect(fetchReadable(url, { product: "Arc 4", signal: stop.signal }))
      .rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("published Web Basics fetch integration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("preserves OvertChat's native fetched-page contract for HTML", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          "<!doctype html><html><head><title>Test article</title></head>" +
            "<body><main><h1>Test article</h1>" +
            "<p>Hello from the article body with enough useful words.</p>" +
            "</main></body></html>",
          { headers: { "content-type": "text/html" } },
        ),
      ),
    );

    await expect(
      fetchReadable("https://1.1.1.1/overtchat-html-contract"),
    ).resolves.toMatchObject({
      kind: "text",
      url: "https://1.1.1.1/overtchat-html-contract",
      title: "Test article",
      content: "Hello from the article body with enough useful words.",
      wordCount: 9,
      contentType: "text/html",
      startIndex: 0,
      returnedChars: 53,
      totalChars: 53,
      truncated: false,
    });
  });

  it("reads a later text chunk using Web Basics pagination", async () => {
    const content = `${"a".repeat(8_000)}${"b".repeat(1_000)}`;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(content, {
          headers: { "content-type": "text/plain" },
        }),
      ),
    );

    await expect(
      fetchReadable("https://1.1.1.1/overtchat-text-pagination", {
        startIndex: 8_000,
      }),
    ).resolves.toMatchObject({
      kind: "text",
      content: "b".repeat(1_000),
      startIndex: 8_000,
      returnedChars: 1_000,
      totalChars: 9_000,
      truncated: false,
    });
  });

  it("returns image bytes for the native tool boundary", async () => {
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(pngBytes, {
          headers: { "content-type": "image/png" },
        }),
      ),
    );

    await expect(
      fetchReadable("https://1.1.1.1/overtchat-image-contract"),
    ).resolves.toEqual({
      kind: "image",
      url: "https://1.1.1.1/overtchat-image-contract",
      data: pngBytes,
      byteLength: pngBytes.byteLength,
      contentType: "image/png",
      extractor: "image",
    });
  });
});

describe("fetch failures shown to users and models", () => {
  function httpStatusError(status: number, message: string): Error {
    const error = new Error(message);
    error.name = "HttpStatusError";
    return Object.assign(error, { status });
  }

  it("turns a Reddit throttle into a plain wait instruction", () => {
    const error = fetchFailure(
      "https://www.reddit.com/r/selfhosted/comments/abc123/title/",
      httpStatusError(
        429,
        "HTTP status 429: Reddit throttles anonymous feed requests to about one per minute per IP; retry after 42s",
      ),
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(
      "Reddit rate limited this server. Try again in 42 seconds.",
    );
  });

  it("suggests about a minute when Reddit omits the reset time", () => {
    const error = fetchFailure(
      "https://redd.it/abc123",
      httpStatusError(
        429,
        "HTTP status 429: Reddit throttles anonymous feed requests to about one per minute per IP",
      ),
    );
    expect((error as Error).message).toBe(
      "Reddit rate limited this server. Try again in about a minute.",
    );
  });

  it("leaves other Reddit errors and other hosts' throttles alone", () => {
    const notFound = httpStatusError(404, "HTTP status 404");
    expect(
      fetchFailure("https://www.reddit.com/comments/abc123", notFound),
    ).toBe(notFound);
    const otherHost = httpStatusError(429, "HTTP status 429");
    expect(fetchFailure("https://example.com/reddit.com", otherHost)).toBe(
      otherHost,
    );
    expect(fetchFailure("not a url", otherHost)).toBe(otherHost);
  });

  it("keeps Web Basics' own message for a throttle elsewhere", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("slow down", { status: 429 })),
    );

    await expect(
      fetchReadable("https://1.1.1.1/overtchat-throttled"),
    ).rejects.toThrow("HTTP status 429");
  });
});
