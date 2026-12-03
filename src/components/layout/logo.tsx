import Link from "next/link";
import { t } from "@/lib/i18n";

export function Logo() {
  return (
    <Link href="/" className="group flex items-center gap-2 rounded-md" aria-label={t.app.name}>
      <span
        aria-hidden
        className="border-gold text-primary flex size-9 items-center justify-center rounded-full border-2 text-lg font-bold"
      >
        م
      </span>
      <span className="text-primary text-2xl font-bold tracking-tight">{t.app.name}</span>
    </Link>
  );
}
