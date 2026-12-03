import "server-only";

/** Email delivery. Real provider is an open decision (docs/DECISIONS.md D-11). */
export interface EmailProvider {
  send(message: {
    to: string;
    subject: string;
    html: string;
    text?: string;
  }): Promise<{ id: string }>;
}

export class MockEmailProvider implements EmailProvider {
  async send(message: { to: string; subject: string; html: string; text?: string }) {
    const id = `mock-email-${Date.now()}`;
    console.info(`[mock-email] to=${message.to} subject="${message.subject}" id=${id}`);
    return { id };
  }
}

export function getEmailProvider(): EmailProvider {
  const name = process.env.EMAIL_PROVIDER ?? "mock";
  switch (name) {
    case "mock":
      return new MockEmailProvider();
    default:
      throw new Error(`Unknown EMAIL_PROVIDER "${name}"`);
  }
}
