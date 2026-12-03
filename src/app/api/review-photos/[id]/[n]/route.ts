import { prisma } from "@/lib/prisma";
import { isPublicReview } from "@/lib/reviews/rules";
import { getCurrentUser } from "@/server/auth/session";
import { getStorage } from "@/server/storage";

/**
 * Review photos are private files (C-12, A-08). Anyone may see the photos of
 * a public review; once an admin hides it, only the author, the hall's
 * manager and admins can. Anything else is a 404, so ids reveal nothing.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; n: string }> },
) {
  const { id, n } = await params;
  const index = Number(n);
  if (!Number.isInteger(index) || index < 0) return new Response(null, { status: 404 });
  const review = await prisma.review.findUnique({
    where: { id },
    select: { photos: true, status: true, customerId: true, hall: { select: { managerId: true } } },
  });
  const key = review?.photos[index];
  if (!review || !key) return new Response(null, { status: 404 });

  const isPublic = isPublicReview(review.status);
  if (!isPublic) {
    const user = await getCurrentUser();
    const allowed =
      !!user &&
      user.status === "ACTIVE" &&
      (user.role === "ADMIN" ||
        user.id === review.customerId ||
        (user.role === "HALL_MANAGER" && user.id === review.hall.managerId));
    if (!allowed) return new Response(null, { status: 404 });
  }
  const file = await getStorage().get(key);
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.contentType,
      // Public photos may be cached briefly; a hidden review must stop showing soon.
      "Cache-Control": isPublic ? "public, max-age=300" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
