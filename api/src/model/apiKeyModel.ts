import { pool } from "../../databases/database";

export interface ApiKeyRecord {
  id: string;
  userId: string;
  teamId: string;
  keyHash: string;
  isActive: boolean;
  expiresAt: Date | null;
  userIsActive: boolean;
  name: string | null;
  userName: string;
  email: string;
  teamName: string;
}

export async function findByHash(keyHash: string): Promise<ApiKeyRecord | null> {
  const result = await pool.query<ApiKeyRecord>(
    `SELECT
       api_key.id,
       api_key.user_id AS "userId",
       api_key.team_id AS "teamId",
       api_key.key_hash AS "keyHash",
       api_key.is_active AS "isActive",
       api_key.expires_at AS "expiresAt",
       api_key.name,
       owner.name AS "userName",
       owner.email,
       owner.is_active AS "userIsActive",
       team.name AS "teamName"
     FROM api_keys AS api_key
     JOIN users AS owner ON owner.id = api_key.user_id
     JOIN teams AS team ON team.id = api_key.team_id
     JOIN user_teams AS membership
       ON membership.user_id = api_key.user_id
       AND membership.team_id = api_key.team_id
     WHERE api_key.key_hash = $1
     LIMIT 1`,
    [keyHash],
  );
  return result.rows[0] ?? null;
}

export async function markUsed(apiKeyId: string): Promise<boolean> {
  const result = await pool.query(
    `UPDATE api_keys
     SET last_used_at = NOW()
     FROM users AS owner, user_teams AS membership
     WHERE api_keys.id = $1
       AND api_keys.user_id = owner.id
       AND owner.is_active
       AND membership.user_id = api_keys.user_id
       AND membership.team_id = api_keys.team_id
       AND api_keys.is_active
       AND (api_keys.expires_at IS NULL OR api_keys.expires_at > NOW())`,
    [apiKeyId],
  );
  return result.rowCount === 1;
}

export async function create(
  userId: string,
  teamId: string,
  keyHash: string,
  name: string | null,
): Promise<string | null> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO api_keys (user_id, team_id, key_hash, name)
     SELECT $1, $2, $3, $4
     WHERE EXISTS (
       SELECT 1
       FROM user_teams AS membership
       JOIN users AS owner ON owner.id = membership.user_id
       WHERE membership.user_id = $1
         AND membership.team_id = $2
         AND owner.is_active
     )
     RETURNING id`,
    [userId, teamId, keyHash, name],
  );
  return result.rows[0]?.id ?? null;
}