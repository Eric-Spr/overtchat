import { readFileSync } from "node:fs";
import zlib from "node:zlib";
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
  return `<?xml version="1.0"?><p:sld><p:cSld><p:spTree><p:sp><p:txBody>${paragraphs}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
}

/** Builds a minimal, valid ZIP (deflate-compressed) with the given entries. */
function buildZip(entries: { name: string; content: string }[]): Buffer {
  const parts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const { name, content } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const raw = Buffer.from(content, "utf8");
    const compressed = zlib.deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const localHeaderOffset = offset;
    parts.push(local, nameBuf, compressed);
    offset += local.length + nameBuf.length + compressed.length;

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(localHeaderOffset, 42);
    centralParts.push(central, nameBuf);
  }
  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, centralDir, eocd]);
}

describe("extractFile (PPTX)", () => {
  it("joins slide paragraphs in numeric slide order, decoding entities", async () => {
    const buffer = buildZip([
      { name: "ppt/slides/slide2.xml", content: slideXml("Second slide") },
      { name: "ppt/slides/slide10.xml", content: slideXml("Tenth slide") },
      {
        name: "ppt/slides/slide1.xml",
        content: slideXml("Hello", "Tom &amp;amp; Jerry &lt;3&gt;"),
      },
      { name: "[Content_Types].xml", content: "<Types/>" },
    ]);

    const result = await extractFile({
      buffer,
      filename: "deck.pptx",
      mediaType: PPTX_TYPE,
    });

    expect(result.category).toBe("document");
    expect(result.mediaType).toBe(PPTX_TYPE);
    expect(result.text).toBe(
      [
        "# Slide 1\nHello\nTom &amp; Jerry <3>",
        "# Slide 2\nSecond slide",
        "# Slide 3\nTenth slide",
      ].join("\n\n"),
    );
  });

  it("is also recognized by extension when the browser sends a generic MIME type", async () => {
    const buffer = buildZip([
      { name: "ppt/slides/slide1.xml", content: slideXml("Only slide") },
    ]);
    const result = await extractFile({
      buffer,
      filename: "deck.pptx",
      mediaType: "application/octet-stream",
    });
    expect(result.text).toBe("# Slide 1\nOnly slide");
  });

  it("rejects a PPTX with no slides", async () => {
    const buffer = buildZip([{ name: "[Content_Types].xml", content: "<Types/>" }]);
    await expect(
      extractFile({ buffer, filename: "empty.pptx", mediaType: PPTX_TYPE }),
    ).rejects.toThrow(ExtractionError);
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
