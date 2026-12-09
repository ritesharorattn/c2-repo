import type { Client } from "pg";

const DATA_SQL_MIGRATION_NAME = "snapshot:data.sql";

export async function applyDataSql(
  client: Client,
  dataSql: string,
): Promise<boolean> {
  const applied = await client.query(
    "SELECT 1 FROM public.schema_migrations WHERE name = $1",
    [DATA_SQL_MIGRATION_NAME],
  );
  if (applied.rowCount) {
    return false;
  }

  const sqlWithoutTransaction = dataSql
    .replace(/^\s*BEGIN\s*;\s*/i, "")
    .replace(/\s*COMMIT\s*;\s*$/i, "");

  await client.query("BEGIN");
  try {
    await client.query(sqlWithoutTransaction);
    await client.query(
      "INSERT INTO public.schema_migrations (name) VALUES ($1)",
      [DATA_SQL_MIGRATION_NAME],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
  return true;
}
