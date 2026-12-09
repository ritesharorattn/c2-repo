import "dotenv/config";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { closeDatabase, pool } from "../../databases/database";
import { applyDataSql } from "./applyDataSql";

async function migrateData(): Promise<void> {
  const dataSql = await readFile(
    resolve(__dirname, "../../databases/data.sql"),
    "utf8",
  );
  const client = await pool.connect();

  try {
    const applied = await applyDataSql(client, dataSql);
    process.stdout.write(
      applied
        ? "Applied api/databases/data.sql\n"
        : "api/databases/data.sql already applied; skipping it\n",
    );
  } finally {
    client.release();
    await closeDatabase();
  }
}

void migrateData().catch((error: unknown) => {
  console.error("Data migration failed", {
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
