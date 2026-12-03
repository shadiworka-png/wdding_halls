import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/server/auth/session";
import { getStorage } from "@/server/storage";

/**
 * Bank-transfer receipts are private: only active admins and the booking's
 * own customer may read one. Anyone else gets 404 so ids reveal nothing.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  const txn = await prisma.transaction.findUnique({
    where: { id },
    select: { receiptUrl: true, booking: { select: { customerId: true } } },
  });
  const allowed =
    user.status === "ACTIVE" &&
    (user.role === "ADMIN" || (user.role === "CUSTOMER" && txn?.booking?.customerId === user.id));
  if (!txn?.receiptUrl || !allowed) return new Response(null, { status: 404 });
  const file = await getStorage().get(txn.receiptUrl);
  if (!file) return new Response(null, { status: 404 });
  const ext = txn.receiptUrl.split(".").pop();
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `inline; filename="receipt.${ext}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
