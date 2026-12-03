import { ForbiddenView } from "@/components/layout/forbidden-view";

/** Rendered with HTTP 403 by forbidden() in server guards. */
export default function Forbidden() {
  return <ForbiddenView />;
}
