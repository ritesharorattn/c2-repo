import "dotenv/config";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Client } from "pg";
import {
  createEmbeddingProvider,
  generateEmbeddings,
} from "../helpers/embeddingProvider";
import { applyDataSql } from "./applyDataSql";

const rootDirectory = resolve(__dirname, "../../../");
const DEMO_DOCUMENT_CODES = [
  "sample-employee-handbook",
  "demo-hr-leave-administration",
  "demo-finance-month-end-close",
];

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
  const applied = await withClient((client) => applyDataSql(client, seed));
  process.stdout.write(
    applied
      ? "Applied sample data\n"
      : "Sample data already applied; skipping it\n",
  );
}

async function indexDemoChunks(): Promise<void> {
  const provider = createEmbeddingProvider();
  const chunks = await withClient(async (client) => {
    const result = await client.query<{ id: string; content: string }>(
      `SELECT chunk.id, chunk.content
       FROM document_chunks AS chunk
       JOIN document_sections AS section ON section.id = chunk.section_id
       JOIN document_versions AS version ON version.id = section.version_id
       JOIN documents AS document ON document.id = version.document_id
       WHERE document.doc_code = ANY($1::TEXT[])
         AND (
           chunk.embedding IS NULL
           OR chunk.metadata->>'embedding_model' IS DISTINCT FROM $2
         )
       ORDER BY document.doc_code, section.sort_order, chunk.chunk_index`,
      [DEMO_DOCUMENT_CODES, provider.model],
    );
    return result.rows;
  });

  if (chunks.length === 0) {
    process.stdout.write(
      `Demo chunks already indexed with ${provider.model}\n`,
    );
    return;
  }

  const embeddings = await generateEmbeddings(
    provider,
    chunks.map((chunk) => chunk.content),
  );
  await withClient(async (client) => {
    await client.query("BEGIN");
    try {
      for (const [index, chunk] of chunks.entries()) {
        await client.query(
          `UPDATE document_chunks
           SET embedding = $1::VECTOR,
               metadata = jsonb_set(
                 metadata,
                 '{embedding_model}',
                 to_jsonb($2::TEXT),
                 TRUE
               )
           WHERE id = $3`,
          [
            `[${embeddings[index]?.join(",") ?? ""}]`,
            provider.model,
            chunk.id,
          ],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  });
  process.stdout.write(
    `Indexed ${chunks.length} demo chunks with ${provider.model}\n`,
  );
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
  await indexDemoChunks();
}

void initializeDatabase().catch((error: unknown) => {
  console.error("Database initialization failed", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    errorMessage: error instanceof Error ? error.message : "Unknown error",
  });
  process.exitCode = 1;
});
