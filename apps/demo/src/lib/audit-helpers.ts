import type { UserRole } from "@prisma/client";
import type { Session } from "next-auth";

export function getActorFromSession(session: Session) {
  return {
    actorId: session.user.id,
    actorName: session.user.name ?? session.user.username ?? "Unknown",
    actorRole: session.user.role as UserRole,
  };
}
