import { pool } from "../../databases/database";

export interface CreateAuditLogInput {
  requestId: string;
  clientId: string | null;
  userId: string | null;
  teamId: string | null;
  apiKeyId: string | null;
  toolName: string;
  queryDigest: string | null;
  outcome: string;
  durationMs: number;
}

export async function createAuditLog(input: CreateAuditLogInput): Promise<void> {
  await pool.query(
    `INSERT INTO audit_logs (
       request_id,
       client_id,
       user_id,
       team_id,
       api_key_id,
       tool_name,
       query_text,
       outcome,
       duration_ms
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      input.requestId,
      input.clientId,
      input.userId,
      input.teamId,
      input.apiKeyId,
      input.toolName,
      input.queryDigest,
      input.outcome,
      input.durationMs,
    ],
  );
}
