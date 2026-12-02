import "dotenv/config";
import { closeDatabase, pool } from "../../databases/database";

const PLACEHOLDER_PASSWORD_HASH = "email-only-login";

const demoUsers = [
  { name: "John Smith", email: "john@company.com", team: "HR" },
  { name: "David Wilson", email: "david@company.com", team: "Finance" },
  { name: "Mike Johnson", email: "mike@company.com", team: "Engineering" },
  { name: "Admin User", email: "admin@company.com", team: "Admin" },
] as const;

function getErrorDetails(error: unknown): {
  errorName: string;
  errorCode?: string;
  errorMessage?: string;
} {
  const details: {
    errorName: string;
    errorCode?: string;
    errorMessage?: string;
  } = {
    errorName: error instanceof Error ? error.name : "UnknownError",
  };
  if (typeof error !== "object" || error === null) {
    return details;
  }
  if ("code" in error && typeof error.code === "string") {
    details.errorCode = error.code;
  }
  if (error instanceof Error) {
    details.errorMessage = error.message.slice(0, 300);
  }
  return details;
}

async function seedDemoUsers(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const teamName of new Set(demoUsers.map((user) => user.team))) {
      await client.query(
        `INSERT INTO teams (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [teamName],
      );
    }

    for (const user of demoUsers) {
      const result = await client.query<{ id: string }>(
        `INSERT INTO users (name, email, password_hash, is_active)
         VALUES ($1, $2, $3, TRUE)
         ON CONFLICT (email) DO UPDATE
         SET name = EXCLUDED.name,
             is_active = TRUE,
             updated_at = NOW()
         RETURNING id`,
        [user.name, user.email, PLACEHOLDER_PASSWORD_HASH],
      );
      const userId = result.rows[0]?.id;
      if (!userId) {
        throw new Error(`Unable to seed account ${user.email}`);
      }
      await client.query(
        `INSERT INTO user_teams (user_id, team_id)
         SELECT $1, id FROM teams WHERE name = $2
         ON CONFLICT (user_id, team_id) DO NOTHING`,
        [userId, user.team],
      );
    }

    await client.query("COMMIT");
    process.stdout.write(`Seeded ${demoUsers.length} users\n`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await closeDatabase();
  }
}

void seedDemoUsers().catch((error: unknown) => {
  console.error("User seeding failed", getErrorDetails(error));
  process.exitCode = 1;
});