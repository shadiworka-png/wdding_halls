/** Whole hours and minutes left until a deadline; null once it has passed. */
export function timeLeft(deadline: Date, now: Date = new Date()): { h: number; m: number } | null {
  const ms = deadline.getTime() - now.getTime();
  if (ms <= 0) return null;
  const totalMinutes = Math.max(1, Math.floor(ms / 60_000));
  return { h: Math.floor(totalMinutes / 60), m: totalMinutes % 60 };
}
