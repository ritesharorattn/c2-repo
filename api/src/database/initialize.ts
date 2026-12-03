import "dotenv/config";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Client } from "pg";

const rootDirectory = resolve(__dirname, "../../../");

async function withClient<T>(action: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({
    host: process.env.PGHOST ?? "localhost",
    port: Number(process.env.PGPORT ?? 5432),
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
  });
  await client.connect();
  try {
    return await action(client);
  } finally {
    await client.end();
  }
}

async function applyBaseSchemaIfFresh(): Promise<void> {
  await withClient(async (client) => {
    const result = await client.query<{ initialized: boolean }>(
      "SELECT to_regclass('public.documents') IS NOT NULL AS initialized",
    );
    if (result.rows[0]?.initialized) {
      process.stdout.write("Base schema already exists; skipping it\n");
      return;
    }

    const schema = await readFile(
      resolve(rootDirectory, "api/databases/dbSchema.sql"),
      "utf8",
    );
    await client.query("BEGIN");
    try {
      await client.query(schema);
      await client.query("COMMIT");
      process.stdout.write("Applied base schema\n");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  });
}

async function applySeedData(): Promise<void> {
  const seed = await readFile(
    resolve(rootDirectory, "api/databases/data.sql"),
    "utf8",
  );
  await withClient((client) => client.query(seed).then(() => undefined));
  process.stdout.write("Applied sample data\n");
}

function runScript(script: string): void {
  execFileSync("npm", ["run", script], {
    cwd: rootDirectory,
    stdio: "inherit",
  });
}

async function initializeDatabase(): Promise<void> {
  await applyBaseSchemaIfFresh();
  runScript("db:migrate");
  await applySeedData();
  runScript("db:seed-demo-users");
}

void initializeDatabase().catch((error: unknown) => {
  console.error("Database initialization failed", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    errorMessage: error instanceof Error ? error.message : "Unknown error",
  });
  process.exitCode = 1;
});
