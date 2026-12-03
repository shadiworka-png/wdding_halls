import { describe, expect, it } from "vitest";
import { checkUpload, detectFileType, isSafeStorageKey } from "./files";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
const pdf = new TextEncoder().encode("%PDF-1.4\n");
const html = new TextEncoder().encode("<html><script>");

describe("upload checks", () => {
  it("detects types by content", () => {
    expect(detectFileType(jpeg)?.mime).toBe("image/jpeg");
    expect(detectFileType(png)?.mime).toBe("image/png");
    expect(detectFileType(webp)?.mime).toBe("image/webp");
    expect(detectFileType(pdf)?.mime).toBe("application/pdf");
    expect(detectFileType(html)).toBeNull();
  });

  it("allows images for photos and PDF or images for documents", () => {
    expect(checkUpload(jpeg, "photo", 100).ok).toBe(true);
    expect(checkUpload(pdf, "photo", 100)).toEqual({ ok: false, error: "fileType" });
    expect(checkUpload(pdf, "document", 100).ok).toBe(true);
    expect(checkUpload(png, "document", 100).ok).toBe(true);
    expect(checkUpload(html, "document", 100)).toEqual({ ok: false, error: "fileType" });
  });

  it("enforces size limits", () => {
    expect(checkUpload(new Uint8Array(), "photo", 100)).toEqual({ ok: false, error: "fileEmpty" });
    expect(checkUpload(jpeg, "photo", 3)).toEqual({ ok: false, error: "fileTooLarge" });
  });

  it("refuses unsafe storage keys", () => {
    expect(isSafeStorageKey("public/halls/abc/photos/x.webp")).toBe(true);
    for (const bad of [
      "",
      "/etc/passwd",
      "public/../private/x.pdf",
      "..",
      "a\\b",
      "public/.hidden",
      "a//b",
    ])
      expect(isSafeStorageKey(bad)).toBe(false);
  });
});
