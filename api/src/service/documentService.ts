import { chunkSection } from "../helpers/sectionChunker";
import {
  createEmbeddingProvider,
  generateEmbeddings,
  type EmbeddingProvider,
} from "../helpers/embeddingProvider";
import { DocumentModel } from "../model";
import { DocumentIngestionError } from "../helpers/metadata";
import type { DocumentMetadata } from "../helpers/types";
import { parseDocument } from "../helpers/documentParser";
import type { ReceivedUpload } from "../helpers/fileStorage";
import {
  finalizeUpload,
  removeStoredDocument,
  removeUpload,
} from "../helpers/fileStorage";
import type { DocumentChunkRecord } from "../model/documentModel";
import type { CurrentUserIdentity } from "../types/auth";

export interface DocumentUploadResult {
  doc_id: string;
  section_count: number;
  chunk_count: number;
  status: DocumentMetadata["status"];
}

const MAX_SECTIONS = 5_000;
const MAX_CHUNKS = 5_000;

interface PreparedDocumentContent {
  provider: EmbeddingProvider;
  sections: Awaited<ReturnType<typeof parseDocument>>;
  chunks: DocumentChunkRecord[];
}

async function prepareDocumentContent(
  upload: ReceivedUpload,
  provider?: EmbeddingProvider,
): Promise<PreparedDocumentContent> {
  const embeddingProvider = provider ?? createEmbeddingProvider();
  const sections = await parseDocument(upload.temporaryPath, upload.format);
  if (sections.length > MAX_SECTIONS) {
    throw new DocumentIngestionError(
      413,
      "The document contains too many sections to process",
    );
  }
  const sectionChunks = sections.map(chunkSection);
  const chunkRecords: DocumentChunkRecord[] = [];
  for (const [sectionIndex, chunks] of sectionChunks.entries()) {
    for (const chunk of chunks) {
      chunkRecords.push({ sectionIndex, chunk, embedding: [] });
    }
  }
  if (chunkRecords.length === 0) {
    throw new Error("Document parsing produced no chunks");
  }
  if (chunkRecords.length > MAX_CHUNKS) {
    throw new DocumentIngestionError(
      413,
      "The document contains too many chunks to process",
    );
  }

  const embeddings = await generateEmbeddings(
    embeddingProvider,
    chunkRecords.map((record) => record.chunk.content),
  );
  if (embeddings.length !== chunkRecords.length) {
    throw new Error("Embedding provider returned an incomplete result");
  }
  for (const [index, embedding] of embeddings.entries()) {
    chunkRecords[index].embedding = embedding;
  }

  return { provider: embeddingProvider, sections, chunks: chunkRecords };
}

export async function processDocumentUpload(
  metadata: DocumentMetadata,
  upload: ReceivedUpload,
  identity: CurrentUserIdentity,
  provider?: EmbeddingProvider,
): Promise<DocumentUploadResult> {
  let fileFinalized = false;
  try {
    const prepared = await prepareDocumentContent(upload, provider);
    await finalizeUpload(upload);
    fileFinalized = true;
    const docId = await DocumentModel.storeDocument({
      metadata,
      fileName: upload.originalFileName,
      storageKey: upload.storageKey,
      sha256: upload.sha256,
      mimeType: upload.mimeType,
      embeddingModel: prepared.provider.model,
      sections: prepared.sections,
      chunks: prepared.chunks,
      teamId: identity.teamId,
      userId: identity.userId,
    });

    return {
      doc_id: docId,
      section_count: prepared.sections.length,
      chunk_count: prepared.chunks.length,
      status: metadata.status,
    };
  } catch (error) {
    try {
      await removeUpload(upload);
    } catch (cleanupError) {
      console.error("Failed to remove an incomplete document upload", {
        errorName:
          cleanupError instanceof Error ? cleanupError.name : "UnknownError",
      });
    }
    if (fileFinalized) {
      console.error("Document upload failed after storing the original file", {
        storageKey: upload.storageKey,
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorCode:
          typeof error === "object" && error !== null && "code" in error
            ? error.code
            : undefined,
        errorMessage: error instanceof Error ? error.message : "Unknown error",
      });
    }
    throw error;
  }
}

export async function processDocumentReplacement(
  documentId: string,
  metadata: DocumentMetadata,
  upload: ReceivedUpload,
  identity: CurrentUserIdentity,
  provider?: EmbeddingProvider,
): Promise<DocumentUploadResult & { version: string }> {
  let fileFinalized = false;
  let persisted = false;
  try {
    const prepared = await prepareDocumentContent(upload, provider);
    await finalizeUpload(upload);
    fileFinalized = true;
    const replacement = await DocumentModel.replaceDocumentContent(
      documentId,
      {
        metadata,
        fileName: upload.originalFileName,
        storageKey: upload.storageKey,
        sha256: upload.sha256,
        mimeType: upload.mimeType,
        embeddingModel: prepared.provider.model,
        sections: prepared.sections,
        chunks: prepared.chunks,
        teamId: identity.teamId,
        userId: identity.userId,
      },
    );
    if (!replacement) {
      throw new DocumentIngestionError(404, "Document not found");
    }
    persisted = true;

    if (
      replacement.previousStorageKey &&
      replacement.previousStorageKey !== upload.storageKey
    ) {
      try {
        await removeStoredDocument(replacement.previousStorageKey);
      } catch (error) {
        console.error("Replaced document's old file could not be removed", {
          documentId,
          storageKey: replacement.previousStorageKey,
          errorName: error instanceof Error ? error.name : "UnknownError",
        });
      }
    }

    return {
      doc_id: documentId,
      section_count: prepared.sections.length,
      chunk_count: prepared.chunks.length,
      status: metadata.status,
      version: replacement.version,
    };
  } catch (error) {
    if (!persisted) {
      try {
        await removeUpload(upload);
      } catch (cleanupError) {
        console.error("Failed to remove a rejected replacement upload", {
          errorName:
            cleanupError instanceof Error ? cleanupError.name : "UnknownError",
        });
      }
    }
    if (fileFinalized && !persisted) {
      console.error("Document replacement failed after storing the new file", {
        documentId,
        storageKey: upload.storageKey,
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    }
    throw error;
  }
}
