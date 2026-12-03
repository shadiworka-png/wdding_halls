import type { Settings } from "@/server/settings/defaults";
import { getChat } from "@/server/chat/service";
import type { EngagementActor } from "@/server/engagement/errors";
import { ChatPanel } from "./chat-panel";

/** Server part of the booking chat: loads (and marks read) the thread for this viewer. */
export async function BookingChat({
  actor,
  bookingId,
  settings,
}: {
  actor: EngagementActor;
  bookingId: string;
  settings: Settings;
}) {
  const chat = await getChat(actor, bookingId, settings);
  return (
    <ChatPanel
      bookingId={bookingId}
      role={chat.role}
      state={chat.state}
      masked={chat.masked}
      hallName={chat.hallName}
      customerName={chat.customerName}
      timeZone={settings.timezone}
      digits={settings.digits}
      messages={chat.messages.map((m) => ({
        id: m.id,
        side: m.side,
        body: m.body,
        mine: m.mine,
        createdAt: m.createdAt.toISOString(),
        readAt: m.readAt?.toISOString() ?? null,
      }))}
    />
  );
}
