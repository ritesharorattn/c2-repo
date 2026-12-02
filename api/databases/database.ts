import { Pool } from "pg";

export const pool = new Pool({
  host: process.env.PGHOST ?? "localhost",
  port: Number(process.env.PGPORT ?? 5432),
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  max: Number(process.env.PGPOOL_MAX ?? 10),
  idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS ?? 10000),
  connectionTimeoutMillis: Number(process.env.PG_CONNECTION_TIMEOUT_MS ?? 5000),
  allowExitOnIdle: true,
});

let closePromise: Promise<void> | undefined;

pool.on("error", (error: Error) => {
  console.error("Unexpected error from idle PostgreSQL client", {
    errorName: error.name,
  });
});

export function closeDatabase(): Promise<void> {
  closePromise ??= pool.end();
  return closePromise;
}
