import { pool } from "../../databases/database";
import type { CurrentUserIdentity } from "../types/auth";

export interface UserListItem {
  userId: string;
  name: string;
  email: string;
  teamId: string;
  teamName: string;
  role: string;
}

interface UserRow {
  userId: string;
  teamId: string;
  name: string;
  email: string;
  teamName: string;
}

const ACTIVE_USER_WITH_TEAM = `
  SELECT
    owner.id AS "userId",
    membership.team_id AS "teamId",
    owner.name,
    owner.email,
    team.name AS "teamName"
  FROM users AS owner
  JOIN user_teams AS membership ON membership.user_id = owner.id
  JOIN teams AS team ON team.id = membership.team_id
  WHERE owner.is_active = TRUE
`;

export async function findActiveUserByEmail(
  email: string,
): Promise<Omit<CurrentUserIdentity, "apiKeyId"> | null> {
  const result = await pool.query<UserRow>(
    `${ACTIVE_USER_WITH_TEAM}
     AND lower(owner.email) = $1
     ORDER BY membership.created_at NULLS LAST, team.name
     LIMIT 1`,
    [email.trim().toLowerCase()],
  );
  const row = result.rows[0];
  if (!row) {
    return null;
  }
  return {
    userId: row.userId,
    teamId: row.teamId,
    name: row.name,
    email: row.email,
    teamName: row.teamName,
  };
}

export async function listUsersForLogin(): Promise<UserListItem[]> {
  console.log("trying to get list of users")
  const result = await pool.query<UserRow>(
    `SELECT DISTINCT ON (owner.id)
       owner.id AS "userId",
       membership.team_id AS "teamId",
       owner.name,
       owner.email,
       team.name AS "teamName"
     FROM users AS owner
     JOIN user_teams AS membership ON membership.user_id = owner.id
     JOIN teams AS team ON team.id = membership.team_id
     WHERE owner.is_active = TRUE
     ORDER BY owner.id, membership.created_at NULLS LAST, team.name`,
  );
  return result.rows.map((row) => ({
    userId: row.userId,
    name: row.name,
    email: row.email,
    teamId: row.teamId,
    teamName: row.teamName,
    role: row.teamName,
  }));
}