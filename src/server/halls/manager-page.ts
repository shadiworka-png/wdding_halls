import "server-only";
import { notFound } from "next/navigation";
import { missingSteps } from "@/lib/halls/completeness";
import { parsePending, withPending } from "@/lib/halls/edit-rules";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { getHallForManager } from "./queries";
import { contentOf } from "./service";

/** Everything a manager hall page needs. 404 when the hall is not this manager's. */
export async function loadManagerHallPage(hallId: string) {
  const user = await requireRole(["HALL_MANAGER"]);
  const [hall, settings] = await Promise.all([getHallForManager(user.id, hallId), getSettings()]);
  if (!hall) notFound();
  const content = contentOf(hall);
  const pending = parsePending(hall.pendingChanges);
  const missing = missingSteps(
    {
      ...content,
      priceCount: hall.pricing.length,
      photoCount: hall.photos.length,
      documentKinds: hall.documents.map((d) => d.kind),
    },
    settings,
  );
  return {
    user,
    hall,
    settings,
    content,
    pending,
    editView: withPending(content, pending),
    missing,
  };
}
