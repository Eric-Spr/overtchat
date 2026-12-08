import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ExtractionError, extractFile } from "@/lib/extract";

const fixture = (name: string) =>
  readFileSync(new URL(`../app/api/uploads/fixtures/${name}`, import.meta.url));

describe("PDF extraction", () => {
  it("reads the text layer without calling OCR", async () => {
    let calls = 0;
    const result = await extractFile({
      buffer: fixture("text.pdf"),
      filename: "text.pdf",
      mediaType: "application/pdf",
      ocrScannedPdf: async () => {
        calls++;
        return new Map();
      },
    });

    expect(result.text).toBe("Selectable text");
    expect(result.pageCount).toBe(1);
    expect(calls).toBe(0);
  });

  it("recognizes a fully scanned PDF through the callback", async () => {
    let requestedPages: number[] = [];
    const result = await extractFile({
      buffer: fixture("scan.pdf"),
      filename: "scan.pdf",
      mediaType: "application/pdf",
      ocrScannedPdf: async (_buffer, pages) => {
        requestedPages = pages;
        return new Map([
          [1, "Quarterly report"],
          [2, "Schöne Grüße aus Köln"],
        ]);
      },
    });

    expect(result.text).toBe("Quarterly report\n\nSchöne Grüße aus Köln");
    expect(result.pageCount).toBe(2);
    expect(requestedPages).toEqual([1, 2]);
  });

  it("only sends the empty pages of a mixed PDF to OCR", async () => {
    let requestedPages: number[] = [];
    const result = await extractFile({
      buffer: fixture("mixed.pdf"),
      filename: "mixed.pdf",
      mediaType: "application/pdf",
      ocrScannedPdf: async (_buffer, pages) => {
        requestedPages = pages;
        return new Map([[2, "Schöne Grüße aus Köln"]]);
      },
    });

    expect(requestedPages).toEqual([2]);
    expect(result.text).toBe("Invoice total: 42\n\nSchöne Grüße aus Köln");
    expect(result.pageCount).toBe(2);
  });

  it("marks a page OCR could not recognize instead of dropping it silently", async () => {
    const result = await extractFile({
      buffer: fixture("scan.pdf"),
      filename: "scan.pdf",
      mediaType: "application/pdf",
      // Only page 1 came back; page 2 is missing from the map entirely.
      ocrScannedPdf: async () => new Map([[1, "Quarterly report"]]),
    });

    expect(result.text).toBe("Quarterly report\n\n[page 2: no text recognized]");
  });

  it("explains a scan when no recognizer is available", async () => {
    await expect(
      extractFile({
        buffer: fixture("scan.pdf"),
        filename: "scan.pdf",
        mediaType: "application/pdf",
      }),
    ).rejects.toThrow("OCR is not supported.");
  });

  it("preserves mixed PDF extraction for callers that do not opt into OCR", async () => {
    const result = await extractFile({
      buffer: fixture("mixed.pdf"),
      filename: "mixed.pdf",
      mediaType: "application/pdf",
    });
    expect(result.text).toBe("Invoice total: 42");
    expect(result.pageCount).toBe(2);
  });

  it.each([
    ["no text", async () => new Map<number, string>()],
    ["an OCR failure", async () => { throw new ExtractionError("OCR unavailable."); }],
  ])("keeps the existing text when OCR returns %s", async (_reason, ocrScannedPdf) => {
    const result = await extractFile({
      buffer: fixture("mixed.pdf"),
      filename: "mixed.pdf",
      mediaType: "application/pdf",
      ocrScannedPdf,
    });
    expect(result.text).toBe("Invoice total: 42\n\n[page 2: no text recognized]");
  });

  it("rejects a scan when recognition finds no text", async () => {
    await expect(
      extractFile({
        buffer: fixture("scan.pdf"),
        filename: "scan.pdf",
        mediaType: "application/pdf",
        ocrScannedPdf: async () => new Map(),
      }),
    ).rejects.toThrow("No readable text recognized");
  });
});

const PPTX_TYPE =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";

function slideXml(...lines: string[]): string {
  const paragraphs = lines
    .map((line) => `<a:p><a:r><a:t>${line}</a:t></a:r></a:p>`)
    .join("");
  return `<?xml version="1.0"?>
    <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
      xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
      <p:cSld><p:spTree><p:sp><p:txBody>${paragraphs}</p:txBody></p:sp></p:spTree></p:cSld>
    </p:sld>`;
}

function presentation(slides: Record<string, string>, order = Object.keys(slides)): Buffer {
  const relationshipNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const ids = order.map((_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 1}"/>`);
  const rels = order.map(
    (name, index) => `<Relationship Id="rId${index + 1}" Type="${relationshipNs}/slide" Target="slides/${name}"/>`,
  );
  return Buffer.from(zipSync({
    "ppt/presentation.xml": strToU8(`<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="${relationshipNs}">
      <p:sldIdLst>${ids.join("")}</p:sldIdLst>
    </p:presentation>`),
    "ppt/_rels/presentation.xml.rels": strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`),
    ...Object.fromEntries(
      Object.entries(slides).map(([name, text]) => [`ppt/slides/${name}`, strToU8(text)]),
    ),
  }));
}

describe("extractFile (PPTX)", () => {
  it("reads slides in presentation order, decoding entities", async () => {
    const buffer = presentation({
      "slide2.xml": slideXml("Second slide"),
      "slide10.xml": slideXml("Tenth slide"),
      "slide1.xml": slideXml("Hello", "Tom &amp;amp; Jerry &lt;3&gt; &#x1F44B;"),
      "orphan.xml": slideXml("Unreferenced slide"),
    }, ["slide10.xml", "slide1.xml", "slide2.xml"]);

    const result = await extractFile({
      buffer,
      filename: "deck.pptx",
      mediaType: PPTX_TYPE,
    });

    expect(result.category).toBe("document");
    expect(result.mediaType).toBe(PPTX_TYPE);
    expect(result.text).toBe(
      [
        "# Slide 1\nTenth slide",
        "# Slide 2\nHello\nTom &amp; Jerry <3> 👋",
        "# Slide 3\nSecond slide",
      ].join("\n\n"),
    );
  });

  it("is also recognized by extension when the browser sends a generic MIME type", async () => {
    const buffer = presentation({ "slide1.xml": slideXml("Only slide") });
    const result = await extractFile({
      buffer,
      filename: "deck.pptx",
      mediaType: "application/octet-stream",
    });
    expect(result.text).toBe("# Slide 1\nOnly slide");
  });

  it("rejects a PPTX with no slides", async () => {
    const buffer = presentation({});
    await expect(
      extractFile({ buffer, filename: "empty.pptx", mediaType: PPTX_TYPE }),
    ).rejects.toThrow("No slides found in PPTX.");
  });

  it("accepts a presentation without text for preview and editing", async () => {
    const buffer = presentation({ "slide1.xml": slideXml(" ") });
    await expect(
      extractFile({ buffer, filename: "empty.pptx", mediaType: PPTX_TYPE }),
    ).resolves.toMatchObject({ category: "document", mediaType: PPTX_TYPE, text: "" });
  });

  it("rejects a corrupt archive", async () => {
    await expect(
      extractFile({
        buffer: Buffer.from("not a zip"),
        filename: "deck.pptx",
        mediaType: PPTX_TYPE,
      }),
    ).rejects.toThrow(ExtractionError);
  });
});
