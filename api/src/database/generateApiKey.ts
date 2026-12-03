import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { closeDatabase, pool } from "../../databases/database";
import { issueApiKey } from "../service/apiKeyService";
import type { CurrentUserIdentity } from "../types/auth";

interface ApiKeyOwner {
  userId: string;
  teamId: string;
  name: string;
  email: string;
  teamName: string;
}

async function generateApiKey(): Promise<void> {
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const arguments_ = process.argv.slice(2);
    if (arguments_.length > 3) {
      throw new Error("Usage: yarn db:create-api-key [email] [team] [name]");
    }
    const [emailArgument, teamArgument, nameArgument] = arguments_;
    const email = (
      emailArgument ?? (await prompt.question("Account email: "))
    ).trim();
    const teamName = (
      teamArgument ?? (await prompt.question("Team: "))
    ).trim();
    const keyName = (
      nameArgument ?? (await prompt.question("Key name (optional): "))
    ).trim();

    if (!email || !teamName) {
      throw new Error("An account email and team are required");
    }

    const result = await pool.query<ApiKeyOwner>(
      `SELECT
         owner.id AS "userId",
         membership.team_id AS "teamId",
         owner.name,
         owner.email,
         team.name AS "teamName"
       FROM users AS owner
       JOIN user_teams AS membership ON membership.user_id = owner.id
       JOIN teams AS team ON team.id = membership.team_id
       WHERE owner.is_active = TRUE
         AND lower(owner.email) = lower($1)
         AND lower(team.name) = lower($2)
       LIMIT 1`,
      [email, teamName],
    );
    const owner = result.rows[0];
    if (!owner) {
      throw new Error("No active account membership matches that email and team");
    }

    const identity: Omit<CurrentUserIdentity, "apiKeyId"> = {
      userId: owner.userId,
      teamId: owner.teamId,
      name: owner.name,
      email: owner.email,
      teamName: owner.teamName,
    };
    const created = await issueApiKey(identity, keyName || null);
    stdout.write(
      `Created a key for ${owner.email} (${owner.teamName}). Copy it now; it cannot be retrieved again:\n${created.apiKey}\n`,
    );
  } finally {
    prompt.close();
    await closeDatabase();
  }
}

void generateApiKey().catch((error: unknown) => {
  console.error(
    "API key generation failed",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
});
