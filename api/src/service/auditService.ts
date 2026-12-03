import { createHash } from "node:crypto";
import * as AuditModel from "../model/auditModel";
import type { CurrentUserIdentity } from "../types/auth";

export type AuditOutcome =
  | "success"
  | "no_evidence"
  | "invalid_request"
  | "unauthorized"
  | "not_found"
  | "error";

export interface AuditEvent {
  requestId: string;
  identity?: CurrentUserIdentity;
  toolName: string;
  query?: string | null;
  outcome: AuditOutcome;
  durationMs: number;
}

function digestQuery(query: string | null | undefined): string | null {
  if (query === null || query === undefined) {
    return null;
  }
  const digest = createHash("sha256").update(query, "utf8").digest("hex");
  return `sha256:${digest}`;
}

export async function recordAuditEvent(event: AuditEvent): Promise<void> {
  await AuditModel.createAuditLog({
    requestId: event.requestId,
    clientId: event.identity?.apiKeyId ?? event.identity?.userId ?? null,
    userId: event.identity?.userId ?? null,
    teamId: event.identity?.teamId ?? null,
    apiKeyId: event.identity?.apiKeyId ?? null,
    toolName: event.toolName,
    queryDigest: digestQuery(event.query),
    outcome: event.outcome,
    durationMs: Math.max(0, Math.round(event.durationMs)),
  });
}
