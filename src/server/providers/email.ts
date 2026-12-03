import "server-only";
import { appendFile } from "node:fs/promises";

/** Email delivery. Real provider is an open decision (docs/DECISIONS.md D-11). */
export type EmailMessage = { to: string; subject: string; html: string; text?: string };

export interface EmailProvider {
  send(message: EmailMessage): Promise<{ id: string }>;
}

/** Development provider: logs the email instead of sending it. */
export class MockEmailProvider implements EmailProvider {
  async send(message: EmailMessage) {
    const id = `mock-email-${Date.now()}`;
    console.info(`[mock-email] to=${message.to} subject="${message.subject}" id=${id}`);
    // Optional outbox file so E2E tests can read what was sent. Mock provider only.
    const outbox = process.env.MOCK_EMAIL_OUTBOX;
    if (outbox)
      await appendFile(
        outbox,
        `${JSON.stringify({ to: message.to, subject: message.subject, text: message.text, at: new Date().toISOString() })}\n`,
      );
    return { id };
  }
}

let override: EmailProvider | null = null;

/** Tests swap in a recording provider. */
export function setEmailProviderForTests(provider: EmailProvider | null) {
  override = provider;
}

export function getEmailProvider(): EmailProvider {
  if (override) return override;
  const name = process.env.EMAIL_PROVIDER ?? "mock";
  switch (name) {
    case "mock":
      return new MockEmailProvider();
    default:
      throw new Error(`Unknown EMAIL_PROVIDER "${name}"`);
  }
}
