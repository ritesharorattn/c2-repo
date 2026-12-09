import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { closeDatabase, pool } from "../../databases/database";

async function migrate(): Promise<void> {
  const migrationDirectory = resolve(__dirname, "../../databases/migrations");
  const files = (await readdir(migrationDirectory))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    for (const file of files) {
      const applied = await client.query(
        "SELECT 1 FROM public.schema_migrations WHERE name = $1",
        [file],
      );
      if (applied.rowCount) {
        continue;
      }

      const sql = await readFile(resolve(migrationDirectory, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO public.schema_migrations (name) VALUES ($1)",
          [file],
        );
        await client.query("COMMIT");
        process.stdout.write(`Applied migration ${file}\n`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    client.release();
    await closeDatabase();
  }
}

void migrate().catch((error: unknown) => {
  console.error("Database migration failed", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    errorCode:
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof error.code === "string"
        ? error.code
        : undefined,
    errorMessage: error instanceof Error ? error.message : "Unknown error",
  });
  process.exitCode = 1;
});
