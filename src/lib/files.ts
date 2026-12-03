/**
 * Upload checks by content, not by the browser-sent MIME type or file name.
 */
export type DetectedType = { mime: string; ext: string };

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const DOCUMENT_TYPES = ["application/pdf", ...PHOTO_TYPES] as const;

export function detectFileType(bytes: Uint8Array): DetectedType | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    return { mime: "image/jpeg", ext: "jpg" };
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  )
    return { mime: "image/png", ext: "png" };
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP")
    return { mime: "image/webp", ext: "webp" };
  if (b.length >= 5 && ascii(b, 0, 5) === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  return null;
}

function ascii(b: Uint8Array, from: number, to: number) {
  return String.fromCharCode(...b.subarray(from, to));
}

export type UploadCheck =
  | { ok: true; type: DetectedType }
  | { ok: false; error: "fileEmpty" | "fileTooLarge" | "fileType" };

export function checkUpload(
  bytes: Uint8Array,
  kind: "photo" | "document",
  maxBytes: number,
): UploadCheck {
  if (bytes.length === 0) return { ok: false, error: "fileEmpty" };
  if (bytes.length > maxBytes) return { ok: false, error: "fileTooLarge" };
  const type = detectFileType(bytes);
  const allowed: readonly string[] = kind === "photo" ? PHOTO_TYPES : DOCUMENT_TYPES;
  if (!type || !allowed.includes(type.mime)) return { ok: false, error: "fileType" };
  return { ok: true, type };
}

/** A storage key must be a plain relative path: no "..", no absolute paths, safe characters. */
export function isSafeStorageKey(key: string): boolean {
  if (!key || key.length > 300 || key.startsWith("/") || key.includes("\\")) return false;
  return key
    .split("/")
    .every((part) => /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(part) && part !== "..");
}

export function contentTypeForKey(key: string): string {
  const ext = key.split(".").pop()?.toLowerCase();
  switch (ext) {
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "pdf":
      return "application/pdf";
    default:
      return "application/octet-stream";
  }
}
