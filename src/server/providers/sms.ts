import "server-only";
import { appendFile } from "node:fs/promises";

/** SMS delivery. Real provider is an open decision (docs/DECISIONS.md D-05). */
export interface SmsProvider {
  send(to: string, body: string): Promise<{ id: string }>;
}

/** Development provider: logs the message to the server console instead of sending it. */
export class MockSmsProvider implements SmsProvider {
  async send(to: string, body: string) {
    const id = `mock-sms-${Date.now()}`;
    console.info(`[mock-sms] to=${to} id=${id}\n${body}`);
    // Optional outbox file so E2E tests can read the code. Mock provider only.
    const outbox = process.env.MOCK_SMS_OUTBOX;
    if (outbox)
      await appendFile(outbox, `${JSON.stringify({ to, body, at: new Date().toISOString() })}\n`);
    return { id };
  }
}

export function getSmsProvider(): SmsProvider {
  const name = process.env.SMS_PROVIDER ?? "mock";
  switch (name) {
    case "mock":
      // TODO(Phase 9): refuse the mock provider in a real production deployment.
      return new MockSmsProvider();
    default:
      throw new Error(`Unknown SMS_PROVIDER "${name}"`);
  }
}
