import { FavouriteButton } from "./favourite-button";
import { CompareButton } from "@/components/compare/compare-button";

export type Viewer = { role: string } | null;

/** Favourite (customers; visitors are asked to sign in) and compare buttons for one hall. */
export function HallCardActions({
  hall,
  viewer,
  favourite,
}: {
  hall: { id: string; slug: string; name: string };
  viewer: Viewer;
  favourite: boolean;
}) {
  const mode = !viewer ? "visitor" : viewer.role === "CUSTOMER" ? "customer" : null;
  return (
    <>
      <CompareButton slug={hall.slug} name={hall.name} />
      {mode && (
        <FavouriteButton hallId={hall.id} hallName={hall.name} initial={favourite} mode={mode} />
      )}
    </>
  );
}
