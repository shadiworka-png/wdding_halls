import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/server/auth/session";
import { canViewHallDocument } from "@/server/halls/access";
import { getStorage } from "@/server/storage";

/**
 * Private legal documents: only the hall's own manager and active admins may
 * read them. Anyone else gets 404 so document ids reveal nothing.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  const doc = await prisma.hallDocument.findUnique({
    where: { id },
    select: {
      fileKey: true,
      fileName: true,
      mimeType: true,
      hall: { select: { managerId: true } },
    },
  });
  if (!doc || !canViewHallDocument(user, doc.hall.managerId))
    return new Response(null, { status: 404 });
  const file = await getStorage().get(doc.fileKey);
  if (!file) return new Response(null, { status: 404 });
  const ext = doc.fileKey.split(".").pop();
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": doc.mimeType || file.contentType,
      "Content-Disposition": `inline; filename="document.${ext}"; filename*=UTF-8''${encodeURIComponent(doc.fileName || `document.${ext}`)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
