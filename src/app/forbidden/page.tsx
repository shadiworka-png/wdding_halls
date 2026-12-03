import { ForbiddenView } from "@/components/layout/forbidden-view";

/** Target of the middleware's 403 rewrite. */
export default function ForbiddenPage() {
  return <ForbiddenView />;
}
