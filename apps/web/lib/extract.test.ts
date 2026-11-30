import zlib from "node:zlib";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ExtractionError, extractFile } from "@/lib/extract";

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
