import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../../databases/database";
import { incrementDocumentVersion } from "../helpers/metadata";
import type {
  DocumentChunk,
  DocumentAudience,
  DocumentMetadata,
  ParsedSection,
} from "../helpers/types";

export interface DocumentChunkRecord {
  sectionIndex: number;
  chunk: DocumentChunk;
  embedding: number[];
}

export interface StoreDocumentInput {
  metadata: DocumentMetadata;
  fileName: string;
  storageKey: string;
  sha256: string;
  mimeType: string;
  embeddingModel: string;
  sections: ParsedSection[];
  chunks: DocumentChunkRecord[];
  teamId: string;
  userId: string;
}

export interface UploadedDocumentSummary {
  doc_id: string;
  title: string;
  category: string;
  team: string;
  audience: DocumentAudience;
  date: string;
  version: string;
  status: DocumentMetadata["status"];
  file_name: string | null;
  can_edit: boolean;
  can_delete: boolean;
}

export interface DocumentPreview {
  doc_id: string;
  sections: Array<{
    id: string;
    heading: string;
    heading_path: string[];
    page_start: number | null;
    page_end: number | null;
    content: string;
  }>;
}

export interface RelevantDocumentChunk {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  category: string;
  team: string;
  audience: DocumentAudience;
  sectionId: string;
  sectionTitle: string;
  headingPath: string[];
  content: string;
  version: string;
  date: string;
  pageStart: number | null;
  pageEnd: number | null;
  similarity: number;
}

export interface SearchDocumentChunksOptions {
  category?: string;
  limit: number;
}

export interface DocumentAccessMetadata {
  accessScope: "all" | "restricted";
  status: string;
  canView: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

function createValues(
  rowCount: number,
  columnCount: number,
  castColumns: Readonly<Record<number, string>> = {},
): string {
  return Array.from({ length: rowCount }, (_, row) => {
    const values = Array.from({ length: columnCount }, (_, column) => {
      const parameter = `$${row * columnCount + column + 1}`;
      const cast = castColumns[column];
      return cast ? `${parameter}::${cast}` : parameter;
    });
    return `(${values.join(", ")})`;
  }).join(", ");
}

function getVersionStatus(status: DocumentMetadata["status"]): "current" | "draft" {
  return status === "Active" ? "current" : "draft";
}

async function insertChunkBatch(
  client: PoolClient,
  records: Array<DocumentChunkRecord & { sectionId: string; chunkOrder: number }>,
  embeddingModel: string,
): Promise<void> {
  const rows = records.map((record) => [
    record.sectionId,
    record.chunkOrder,
    record.chunk.content,
    `[${record.embedding.join(",")}]`,
    record.chunk.tokenCount,
    JSON.stringify({
      heading_path: record.chunk.headingPath,
      page_start: record.chunk.pageStart,
      page_end: record.chunk.pageEnd,
      embedding_model: embeddingModel,
    }),
  ]);
  await client.query(
    `INSERT INTO document_chunks (
       section_id,
       chunk_index,
       content,
       embedding,
       token_count,
       metadata
     )
     VALUES ${createValues(rows.length, 6, { 3: "vector", 5: "jsonb" })}`,
    rows.flat(),
  );
}

async function insertSectionsAndChunks(
  client: PoolClient,
  versionId: string,
  sections: ParsedSection[],
  chunks: DocumentChunkRecord[],
  embeddingModel: string,
): Promise<void> {
  const sectionValues = sections.map((section, index) => [
    versionId,
    section.heading,
    index + 1,
  ]);
  const insertedSections = await client.query<{
    id: string;
    sort_order: number;
  }>(
    `INSERT INTO document_sections (version_id, title, sort_order)
     VALUES ${createValues(sectionValues.length, 3)}
     RETURNING id, sort_order`,
    sectionValues.flat(),
  );
  const sectionIds = new Map(
    insertedSections.rows.map((section) => [section.sort_order, section.id]),
  );
  const chunkCounts = new Map<number, number>();
  const storedChunks = chunks.map((record) => {
    const sectionId = sectionIds.get(record.sectionIndex + 1);
    if (!sectionId) {
      throw new Error("Chunk references a section that was not inserted");
    }
    const chunkOrder = (chunkCounts.get(record.sectionIndex) ?? 0) + 1;
    chunkCounts.set(record.sectionIndex, chunkOrder);
    return { ...record, sectionId, chunkOrder };
  });

  for (let start = 0; start < storedChunks.length; start += 100) {
    await insertChunkBatch(
      client,
      storedChunks.slice(start, start + 100),
      embeddingModel,
    );
  }
}

async function insertVersion(
  client: PoolClient,
  documentId: string,
  version: string,
  effectiveDate: string,
  status: "current" | "draft",
  filePath: string | null,
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO document_versions (
       document_id,
       version,
       effective_date,
       status,
       file_path
     )
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [documentId, version, effectiveDate, status, filePath],
  );
  const id = result.rows[0]?.id;
  if (!id) {
    throw new Error("Document version insert did not return an ID");
  }
  return id;
}

export async function storeDocument(
  input: StoreDocumentInput,
): Promise<string> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const documentResult = await client.query<{ id: string }>(
      `INSERT INTO documents (
         title,
         doc_code,
         category,
         source_filename,
         access_scope,
         status,
         created_by
       )
       VALUES ($1, $2, $3, $4, 'restricted', 'active', $5)
       RETURNING id`,
      [
        input.metadata.title,
        `doc-${randomUUID()}`,
        input.metadata.category,
        input.fileName,
        input.userId,
      ],
    );
    const documentId = documentResult.rows[0]?.id;
    if (!documentId) {
      throw new Error("Document insert did not return an ID");
    }
    const versionId = await insertVersion(
      client,
      documentId,
      input.metadata.version,
      input.metadata.date,
      getVersionStatus(input.metadata.status),
      input.storageKey,
    );
    await client.query(
      `INSERT INTO document_permissions (
         document_id, team_id, can_view, can_edit, can_delete
       )
       VALUES ($1, $2, TRUE, TRUE, TRUE)`,
      [documentId, input.teamId],
    );
    await insertSectionsAndChunks(
      client,
      versionId,
      input.sections,
      input.chunks,
      input.embeddingModel,
    );

    await client.query("COMMIT");
    return documentId;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("Document upload transaction rollback failed", {
        errorName:
          rollbackError instanceof Error ? rollbackError.name : "UnknownError",
      });
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function listDocuments(
  teamId: string,
): Promise<UploadedDocumentSummary[]> {
  const result = await pool.query<UploadedDocumentSummary>(
    `SELECT
       document.id AS doc_id,
       document.title,
       document.category,
       team.name AS team,
       CASE
         WHEN document.access_scope = 'all' THEN 'General'
         ELSE team.name
       END AS audience,
       to_char(version.effective_date, 'YYYY-MM-DD') AS date,
       version.version,
       CASE
         WHEN document.status = 'archived' THEN 'In review'
         WHEN version.status = 'draft' THEN 'In review'
         ELSE 'Active'
       END AS status,
       document.source_filename AS file_name,
       COALESCE(permission.can_edit, FALSE) AS can_edit,
       COALESCE(permission.can_delete, FALSE) AS can_delete
     FROM documents AS document
     JOIN LATERAL (
       SELECT version, effective_date, status
       FROM document_versions
       WHERE document_id = document.id
       ORDER BY created_at DESC
       LIMIT 1
     ) AS version ON TRUE
     JOIN teams AS team ON team.id = $1
     LEFT JOIN document_permissions AS permission
       ON permission.document_id = document.id
       AND permission.team_id = $1
     WHERE document.status = 'active'
       AND (
         document.access_scope = 'all'
         OR permission.can_view = TRUE
       )
     ORDER BY document.created_at DESC, document.title ASC`,
    [teamId],
  );
  return result.rows;
}

export async function getDocumentPreview(
  documentId: string,
): Promise<DocumentPreview | null> {
  const documentResult = await pool.query<{ doc_id: string }>(
    "SELECT id AS doc_id FROM documents WHERE id = $1",
    [documentId],
  );
  const document = documentResult.rows[0];
  if (!document) {
    return null;
  }

  const sectionResult = await pool.query<DocumentPreview["sections"][number]>(
    `SELECT
       section.id,
       section.title AS heading,
       COALESCE(
         (
           SELECT chunk.metadata->'heading_path'
           FROM document_chunks AS chunk
           WHERE chunk.section_id = section.id
           ORDER BY chunk.chunk_index
           LIMIT 1
         ),
         '[]'::JSONB
       ) AS heading_path,
       MIN(NULLIF(chunk.metadata->>'page_start', '')::INTEGER) AS page_start,
       MAX(NULLIF(chunk.metadata->>'page_end', '')::INTEGER) AS page_end,
       COALESCE(
         string_agg(chunk.content, E'\\n\\n' ORDER BY chunk.chunk_index),
         ''
       ) AS content
     FROM document_sections AS section
     JOIN LATERAL (
       SELECT id
       FROM document_versions
       WHERE document_id = $1
       ORDER BY created_at DESC
       LIMIT 1
     ) AS version ON version.id = section.version_id
     LEFT JOIN document_chunks AS chunk ON chunk.section_id = section.id
     GROUP BY section.id, section.title, section.sort_order
     ORDER BY section.sort_order`,
    [documentId],
  );
  return { doc_id: document.doc_id, sections: sectionResult.rows };
}

const ACCESS_METADATA_SELECT = `
  SELECT
    document.access_scope AS "accessScope",
    document.status,
    COALESCE(permission.can_view, FALSE) AS "canView",
    COALESCE(permission.can_edit, FALSE) AS "canEdit",
    COALESCE(permission.can_delete, FALSE) AS "canDelete"
  FROM documents AS document
  LEFT JOIN document_permissions AS permission
    ON permission.document_id = document.id
    AND permission.team_id = $2
`;

export async function getDocumentAccessMetadata(
  documentId: string,
  teamId: string,
): Promise<DocumentAccessMetadata | null> {
  const result = await pool.query<DocumentAccessMetadata>(
    `${ACCESS_METADATA_SELECT} WHERE document.id = $1`,
    [documentId, teamId],
  );
  return result.rows[0] ?? null;
}

export async function getSectionAccessMetadata(
  documentId: string,
  sectionId: string,
  teamId: string,
): Promise<DocumentAccessMetadata | null> {
  const result = await pool.query<DocumentAccessMetadata>(
    `${ACCESS_METADATA_SELECT}
     JOIN document_versions AS version
       ON version.document_id = document.id
     JOIN document_sections AS section
       ON section.version_id = version.id
     WHERE document.id = $1 AND section.id = $3`,
    [documentId, teamId, sectionId],
  );
  return result.rows[0] ?? null;
}

export async function getSection(
  documentId: string,
  sectionId: string,
): Promise<DocumentPreview["sections"][number] | null> {
  const result = await pool.query<DocumentPreview["sections"][number]>(
    `SELECT
       section.id,
       section.title AS heading,
       COALESCE(
         (
           SELECT chunk.metadata->'heading_path'
           FROM document_chunks AS chunk
           WHERE chunk.section_id = section.id
           ORDER BY chunk.chunk_index
           LIMIT 1
         ),
         '[]'::JSONB
       ) AS heading_path,
       MIN(NULLIF(chunk.metadata->>'page_start', '')::INTEGER) AS page_start,
       MAX(NULLIF(chunk.metadata->>'page_end', '')::INTEGER) AS page_end,
       COALESCE(
         string_agg(chunk.content, E'\\n\\n' ORDER BY chunk.chunk_index),
         ''
       ) AS content
     FROM document_sections AS section
     JOIN document_versions AS version
       ON version.id = section.version_id
     LEFT JOIN document_chunks AS chunk ON chunk.section_id = section.id
     WHERE version.document_id = $1 AND section.id = $2
     GROUP BY section.id, section.title, section.sort_order`,
    [documentId, sectionId],
  );
  return result.rows[0] ?? null;
}

export async function searchDocumentChunks(
  embedding: number[],
  embeddingModel: string,
  teamId: string,
  options: SearchDocumentChunksOptions,
): Promise<RelevantDocumentChunk[]> {
  const vector = `[${embedding.join(",")}]`;
  const result = await pool.query<RelevantDocumentChunk>(
    `SELECT
       chunk.id AS "chunkId",
       document.id AS "documentId",
       document.title AS "documentTitle",
       document.category,
       team.name AS team,
       CASE
         WHEN document.access_scope = 'all' THEN 'General'
         ELSE team.name
       END AS audience,
       section.id AS "sectionId",
       section.title AS "sectionTitle",
       COALESCE(chunk.metadata->'heading_path', '[]'::JSONB) AS "headingPath",
       chunk.content,
       version.version,
       to_char(version.effective_date, 'YYYY-MM-DD') AS date,
       NULLIF(chunk.metadata->>'page_start', '')::INTEGER AS "pageStart",
       NULLIF(chunk.metadata->>'page_end', '')::INTEGER AS "pageEnd",
       1 - (chunk.embedding <=> $1::vector) AS similarity
     FROM document_chunks AS chunk
     JOIN document_sections AS section ON section.id = chunk.section_id
     JOIN document_versions AS version ON version.id = section.version_id
     JOIN documents AS document ON document.id = version.document_id
     JOIN teams AS team ON team.id = $3
     LEFT JOIN document_permissions AS permission
       ON permission.document_id = document.id
       AND permission.team_id = $3
     WHERE document.status = 'active'
       AND version.status = 'current'
       AND chunk.metadata->>'embedding_model' = $2
       AND vector_dims(chunk.embedding) = vector_dims($1::vector)
       AND (
         document.access_scope = 'all'
         OR permission.can_view = TRUE
       )
       AND ($4::TEXT IS NULL OR document.category = $4)
     ORDER BY chunk.embedding <=> $1::vector
     LIMIT $5`,
    [vector, embeddingModel, teamId, options.category ?? null, options.limit],
  );
  return result.rows;
}

export async function updateDocument(
  documentId: string,
  metadata: DocumentMetadata,
): Promise<string | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const currentResult = await client.query<{ id: string; version: string }>(
      `SELECT id, version
       FROM document_versions
       WHERE document_id = $1
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [documentId],
    );
    const current = currentResult.rows[0];
    if (!current) {
      await client.query("ROLLBACK");
      return null;
    }
    const version = incrementDocumentVersion(current.version);
    await client.query(
      `UPDATE documents
       SET title = $2,
           category = $3,
           updated_at = NOW()
       WHERE id = $1`,
      [documentId, metadata.title, metadata.category],
    );
    await client.query(
      `UPDATE document_versions
       SET version = $2,
           effective_date = $3,
           status = $4
       WHERE id = $1`,
      [current.id, version, metadata.date, getVersionStatus(metadata.status)],
    );
    await client.query("COMMIT");
    return version;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("Document metadata update rollback failed", {
        errorName:
          rollbackError instanceof Error ? rollbackError.name : "UnknownError",
      });
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function replaceDocumentContent(
  documentId: string,
  input: StoreDocumentInput,
): Promise<{ version: string; previousStorageKey: string | null } | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const currentResult = await client.query<{
      id: string;
      version: string;
      file_path: string | null;
    }>(
      `SELECT id, version, file_path
       FROM document_versions
       WHERE document_id = $1
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [documentId],
    );
    const current = currentResult.rows[0];
    if (!current) {
      await client.query("ROLLBACK");
      return null;
    }

    const version = incrementDocumentVersion(current.version);
    await client.query(
      `UPDATE documents
       SET title = $2,
           category = $3,
           source_filename = $4,
           status = 'active',
           updated_at = NOW()
       WHERE id = $1`,
      [
        documentId,
        input.metadata.title,
        input.metadata.category,
        input.fileName,
      ],
    );
    await client.query(
      "UPDATE document_versions SET status = 'superseded' WHERE id = $1",
      [current.id],
    );
    const versionId = await insertVersion(
      client,
      documentId,
      version,
      input.metadata.date,
      getVersionStatus(input.metadata.status),
      input.storageKey,
    );
    await insertSectionsAndChunks(
      client,
      versionId,
      input.sections,
      input.chunks,
      input.embeddingModel,
    );
    await client.query("COMMIT");
    return { version, previousStorageKey: current.file_path };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("Document content replacement rollback failed", {
        errorName:
          rollbackError instanceof Error ? rollbackError.name : "UnknownError",
      });
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function deleteDocument(
  documentId: string,
): Promise<{ storageKey: string | null } | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const fileResult = await client.query<{ file_path: string | null }>(
      `SELECT file_path
       FROM document_versions
       WHERE document_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [documentId],
    );
    if (fileResult.rowCount === 0) {
      await client.query("ROLLBACK");
      return null;
    }
    const deleted = await client.query(
      "DELETE FROM documents WHERE id = $1",
      [documentId],
    );
    await client.query("COMMIT");
    return deleted.rowCount === 1
      ? { storageKey: fileResult.rows[0]?.file_path ?? null }
      : null;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("Document deletion transaction rollback failed", {
        errorName:
          rollbackError instanceof Error ? rollbackError.name : "UnknownError",
      });
    }
    throw error;
  } finally {
    client.release();
  }
}
