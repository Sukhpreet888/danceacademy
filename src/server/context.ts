import type { AuditActor } from "./audit";

export interface Actor extends AuditActor {
  userId: string | null;
  name: string;
  email?: string | null;
  isSuperAdmin: boolean;
}

export const SYSTEM_ACTOR: Actor = { userId: null, name: "System", isSuperAdmin: false };
