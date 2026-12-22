import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  createUpload: vi.fn(),
  writeFile: vi.fn(),
  recognizeScannedPdf: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("node:fs/promises", () => ({ default: { writeFile: mocks.writeFile } }));
vi.mock("@/lib/auth/server", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("@/lib/db/uploads", () => ({
  createUpload: mocks.createUpload,
  uploadPath: (id: string) => `/uploads/${id}`,
}));
vi.mock("@/lib/sandbox/pdf-ocr", () => ({
  recognizeScannedPdf: mocks.recognizeScannedPdf,
}));

import { ExtractionError } from "@/lib/extract";
import { resetSandboxStatusForTests } from "@/lib/sandbox/client";
import { POST } from "./route";

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url));

function uploadRequest(file: File): Request {
  const form = new FormData();
  form.set("file", file);
  return new Request("http://localhost/api/uploads", { method: "POST", body: form });
}

const scanned = () =>
  new File([fixture("scan.pdf")], "scan.pdf", { type: "application/pdf" });

describe("PDF upload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({ user: { id: "user-id" } });
    mocks.recognizeScannedPdf.mockResolvedValue(
      new Map([[1, "Quarterly report"], [2, "Schöne Grüße aus Köln"]]),
    );
  });

  it("stores the text layer of a normal PDF without OCR", async () => {
    const response = await POST(
      uploadRequest(new File([fixture("text.pdf")], "text.pdf", { type: "application/pdf" })),
    );

    expect(response.status).toBe(200);
    expect(mocks.recognizeScannedPdf).not.toHaveBeenCalled();
    expect(mocks.createUpload).toHaveBeenCalledWith(
      expect.objectContaining({ mediaType: "application/pdf", category: "document", pageCount: 1, extractedText: "Selectable text" }),
    );
    expect(await response.json()).toEqual(expect.objectContaining({ mediaType: "application/pdf", pageCount: 1 }));
  });

  it("stores recognized text for a fully scanned PDF", async () => {
    const response = await POST(uploadRequest(scanned()));

    expect(response.status).toBe(200);
    expect(mocks.recognizeScannedPdf).toHaveBeenCalledWith(expect.any(Buffer), [1, 2]);
    expect(mocks.createUpload).toHaveBeenCalledWith(
      expect.objectContaining({
        extractedText: "Quarterly report\n\nSchöne Grüße aus Köln",
        pageCount: 2,
      }),
    );
    expect(mocks.writeFile).toHaveBeenCalledTimes(1);
  });

  it("only sends a mixed PDF's empty pages to OCR", async () => {
    mocks.recognizeScannedPdf.mockResolvedValue(new Map([[2, "Schöne Grüße aus Köln"]]));
    const response = await POST(
      uploadRequest(new File([fixture("mixed.pdf")], "mixed.pdf", { type: "application/pdf" })),
    );

    expect(response.status).toBe(200);
    expect(mocks.recognizeScannedPdf).toHaveBeenCalledWith(expect.any(Buffer), [2]);
    expect(mocks.createUpload).toHaveBeenCalledWith(
      expect.objectContaining({
        extractedText: "Invoice total: 42\n\nSchöne Grüße aus Köln",
        pageCount: 2,
      }),
    );
  });

  it("accepts a mixed PDF when the sandbox is unavailable", async () => {
    mocks.recognizeScannedPdf.mockRejectedValue(
      new ExtractionError("The PDF text recognition service is unavailable."),
    );
    const response = await POST(
      uploadRequest(new File([fixture("mixed.pdf")], "mixed.pdf", { type: "application/pdf" })),
    );

    expect(response.status).toBe(200);
    expect(mocks.createUpload).toHaveBeenCalledWith(
      expect.objectContaining({
        extractedText: "Invoice total: 42\n\n[page 2: no text recognized]",
        pageCount: 2,
      }),
    );
  });

  it("answers with the recognition error for a pure scan instead of saving the upload", async () => {
    const error = "Scanned PDF uploads require a code sandbox with OCR support.";
    mocks.recognizeScannedPdf.mockRejectedValue(
      new ExtractionError(error),
    );

    const response = await POST(uploadRequest(scanned()));

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error });
    expect(mocks.createUpload).not.toHaveBeenCalled();
    expect(mocks.writeFile).not.toHaveBeenCalled();
  });

  it("returns a retryable status for a pure scan when the sandbox is busy", async () => {
    mocks.recognizeScannedPdf.mockRejectedValue(new ExtractionError("The PDF text recognition service is busy.", 429));
    const response = await POST(uploadRequest(scanned()));
    expect(response.status).toBe(429);
    expect(mocks.createUpload).not.toHaveBeenCalled();
  });

  it.skipIf(!process.env.PDF_OCR_TEST_SANDBOX_URL)("recognizes an upside-down scan with a real sandbox", async () => {
    vi.stubEnv("SANDBOX_URL", process.env.PDF_OCR_TEST_SANDBOX_URL);
    vi.stubEnv("SANDBOX_TOKEN", process.env.PDF_OCR_TEST_SANDBOX_TOKEN);
    try {
      const { recognizeScannedPdf } = await vi.importActual<typeof import("@/lib/sandbox/pdf-ocr")>(
        "@/lib/sandbox/pdf-ocr",
      );
      mocks.recognizeScannedPdf.mockImplementationOnce(recognizeScannedPdf);
      const response = await POST(
        uploadRequest(new File([fixture("rotated.pdf")], "rotated.pdf", { type: "application/pdf" })),
      );

      expect(response.status).toBe(200);
      expect(mocks.createUpload).toHaveBeenCalledWith(
        expect.objectContaining({
          extractedText: expect.stringContaining("Quarterly report for the northern district"),
        }),
      );
    } finally {
      resetSandboxStatusForTests();
      vi.unstubAllEnvs();
    }
  }, 30_000);
});


/** Posts a text file whose multipart filename is exactly `sentName`. */
async function storedName(sentName: string, client?: string): Promise<string> {
  const form = new FormData();
  form.append("file", new File(["hello"], sentName, { type: "text/plain" }));
  const response = await POST(
    new Request("http://localhost/api/uploads", {
      method: "POST",
      body: form,
      headers: client ? { "X-OvertChat-Client": client } : undefined,
    }),
  );
  expect(response.status).toBe(200);
  const { filename } = (await response.json()) as { filename: string };
  expect(mocks.createUpload).toHaveBeenCalledWith(
    expect.objectContaining({ filename }),
  );
  return filename;
}

describe("upload filename", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({ user: { id: "user-id" } });
  });

  it.each([
    ["Annual%20Report%20(1).txt", "Annual Report (1).txt"],
    ["r%C3%A9sum%C3%A9.txt", "résumé.txt"],
    ["%E6%8A%A5%E5%91%8A.txt", "报告.txt"],
    ["100%25.txt", "100%.txt"],
    ["b5d6d668-643a-4526-b9a1-17504b043a2a.txt", "b5d6d668-643a-4526-b9a1-17504b043a2a.txt"],
  ])("reads the mobile app's %s as %s", async (sent, stored) => {
    expect(await storedName(sent, "mobile/1.33.0")).toBe(stored);
  });

  it("keeps a mobile name that is not valid percent-encoding", async () => {
    expect(await storedName("100%.txt", "mobile/1.33.0")).toBe("100%.txt");
  });

  it.each([undefined, "web"])(
    "leaves a browser's filename as sent (client %s)",
    async (client) => {
      expect(await storedName("Q3%20notes.txt", client)).toBe("Q3%20notes.txt");
      expect(await storedName("Annual Report (1).txt", client)).toBe(
        "Annual Report (1).txt",
      );
    },
  );
});
