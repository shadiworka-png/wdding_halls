/** Pure access rules for hall data. Tested in access.test.ts. */
type Subject = { id: string; role: string; status: string };

/** Legal documents are private: the hall's own manager and admins only. */
export function canViewHallDocument(
  user: Subject | null | undefined,
  hallManagerId: string,
): boolean {
  if (!user || user.status !== "ACTIVE") return false;
  if (user.role === "ADMIN") return true;
  return user.role === "HALL_MANAGER" && user.id === hallManagerId;
}
