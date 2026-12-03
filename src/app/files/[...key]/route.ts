import { isSafeStorageKey } from "@/lib/files";
import { getStorage } from "@/server/storage";

/** Serves PUBLIC files only (hall photos). Private documents never go through here. */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key: parts } = await params;
  const key = parts.join("/");
  if (parts[0] !== "public" || !isSafeStorageKey(key)) return new Response(null, { status: 404 });
  const file = await getStorage().get(key);
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
