"use client";

import { t } from "@/lib/i18n";

/**
 * Last-resort 500 page when the root layout itself fails. It replaces the
 * whole document, so it brings its own <html> and plain inline styles.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#faf7f5",
          color: "#2b1d22",
        }}
      >
        <main role="alert" style={{ maxWidth: 480, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 24 }}>{t.serverError.title}</h1>
          <p>{t.serverError.body}</p>
          <button
            onClick={reset}
            style={{
              marginTop: 16,
              padding: "10px 20px",
              borderRadius: 8,
              border: 0,
              background: "#7b2d4f",
              color: "#fff",
              fontSize: 16,
              cursor: "pointer",
            }}
          >
            {t.serverError.retry}
          </button>
          {error.digest && (
            <p style={{ fontSize: 12, opacity: 0.7 }}>
              {t.serverError.reference}: <bdi dir="ltr">{error.digest}</bdi>
            </p>
          )}
        </main>
      </body>
    </html>
  );
}
