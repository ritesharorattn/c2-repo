import type { Request } from "express";
import {
  EmbeddingProviderError,
  createEmbeddingProvider,
} from "../helpers/embeddingProvider";
import {
  DocumentIngestionError,
  parseDocumentMetadata,
} from "../helpers/metadata";
import {
  receiveMultipartUpload,
  removeStoredDocument,
  removeUpload,
  type ReceivedUpload,
} from "../helpers/fileStorage";
import { databaseErrorMessage, databaseErrorStatus } from "../helpers/httpErrors";
import * as DocumentModel from "../model/documentModel";
import {
  assertDocumentAccess,
  assertSectionAccess,
  ResourceNotFoundError,
} from "./accessControl";
import {
  processDocumentReplacement,
  processDocumentUpload,
} from "./documentService";
import type { CurrentUserIdentity } from "../types/auth";

const DOCUMENT_ID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;

export type DocumentHttpResult =
  | { status: number; json: unknown; noStore?: boolean }
  | { status: 204 };

function unauthorized(): DocumentHttpResult {
  return { status: 401, json: { error: "Unauthorized" } };
}

function notFound(): DocumentHttpResult {
  return { status: 404, json: { error: "Not found" } };
}

function invalidId(message: string): DocumentHttpResult {
  return { status: 400, json: { error: message } };
}

export async function listDocumentsForUser(
  identity: CurrentUserIdentity | undefined,
): Promise<DocumentHttpResult> {
  if (!identity) {
    return unauthorized();
  }
  try {
    const documents = await DocumentModel.listDocuments(identity.teamId);
    return { status: 200, json: { documents }, noStore: true };
  } catch (error) {
    console.error("Failed to list uploaded documents", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorCode:
        typeof error === "object" && error && "code" in error
          ? error.code
          : undefined,
    });
    return {
      status: databaseErrorStatus(error),
      json: { error: databaseErrorMessage(error) },
    };
  }
}

export async function previewDocumentForUser(
  identity: CurrentUserIdentity | undefined,
  documentId: string | undefined,
): Promise<DocumentHttpResult> {
  if (!documentId || !DOCUMENT_ID_PATTERN.test(documentId)) {
    return invalidId("Invalid document ID");
  }
  if (!identity) {
    return unauthorized();
  }
  try {
    await assertDocumentAccess(identity, documentId, "view");
    const preview = await DocumentModel.getDocumentPreview(documentId);
    if (!preview) {
      return notFound();
    }
    return { status: 200, json: preview, noStore: true };
  } catch (error) {
    if (error instanceof ResourceNotFoundError) {
      return notFound();
    }
    console.error("Failed to load document preview", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      status: databaseErrorStatus(error),
      json: { error: databaseErrorMessage(error) },
    };
  }
}

export async function getDocumentSectionForUser(
  identity: CurrentUserIdentity | undefined,
  documentId: string | undefined,
  sectionId: string | undefined,
): Promise<DocumentHttpResult> {
  if (
    !documentId ||
    !DOCUMENT_ID_PATTERN.test(documentId) ||
    typeof sectionId !== "string" ||
    !DOCUMENT_ID_PATTERN.test(sectionId)
  ) {
    return invalidId("Invalid document or section ID");
  }
  if (!identity) {
    return unauthorized();
  }
  try {
    await assertSectionAccess(identity, documentId, sectionId);
    const section = await DocumentModel.getSection(documentId, sectionId);
    if (!section) {
      return notFound();
    }
    return { status: 200, json: section, noStore: true };
  } catch (error) {
    if (error instanceof ResourceNotFoundError) {
      return notFound();
    }
    console.error("Failed to load document section", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      status: databaseErrorStatus(error),
      json: { error: databaseErrorMessage(error) },
    };
  }
}

export async function updateDocumentForUser(
  identity: CurrentUserIdentity | undefined,
  documentId: string | undefined,
  request: Request,
): Promise<DocumentHttpResult> {
  if (!documentId || !DOCUMENT_ID_PATTERN.test(documentId)) {
    return invalidId("Invalid document ID");
  }
  if (!identity) {
    return unauthorized();
  }

  let upload: ReceivedUpload | undefined;
  let persisted = false;
  try {
    await assertDocumentAccess(identity, documentId, "edit");
    const contentType = request.headers["content-type"] ?? "";
    let metadataValue: string;
    if (/^multipart\/form-data(?:;|$)/iu.test(contentType)) {
      const received = await receiveMultipartUpload(request, {
        fileRequired: false,
      });
      metadataValue = received.metadata;
      upload = received.upload;
    } else {
      metadataValue = JSON.stringify(request.body);
    }
    const metadata = parseDocumentMetadata(metadataValue);
    if (upload) {
      const result = await processDocumentReplacement(
        documentId,
        metadata,
        upload,
        identity,
        createEmbeddingProvider(),
      );
      persisted = true;
      return { status: 200, json: result };
    }
    const version = await DocumentModel.updateDocument(documentId, metadata);
    if (!version) {
      return notFound();
    }
    return { status: 200, json: { doc_id: documentId, version } };
  } catch (error) {
    if (upload && !persisted) {
      try {
        await removeUpload(upload);
      } catch (cleanupError) {
        console.error("Failed to clean up a rejected document replacement", {
          errorName:
            cleanupError instanceof Error ? cleanupError.name : "UnknownError",
        });
      }
    }
    if (error instanceof DocumentIngestionError) {
      return { status: error.statusCode, json: { error: error.message } };
    }
    if (error instanceof ResourceNotFoundError) {
      return notFound();
    }
    if (error instanceof EmbeddingProviderError) {
      console.error("Document replacement embedding failed", {
        kind: error.kind,
        errorName: error.name,
      });
      return {
        status: error.kind === "response" ? 502 : 503,
        json: {
          error:
            error.kind === "configuration"
              ? "Embedding service is not configured"
              : "Embedding service is unavailable",
        },
      };
    }
    console.error(
      upload ? "Failed to replace document content" : "Failed to update metadata",
      { errorName: error instanceof Error ? error.name : "UnknownError" },
    );
    return {
      status: databaseErrorStatus(error),
      json: {
        error: upload
          ? "Unable to replace document content"
          : databaseErrorMessage(error),
      },
    };
  }
}

export async function deleteDocumentForUser(
  identity: CurrentUserIdentity | undefined,
  documentId: string | undefined,
): Promise<DocumentHttpResult> {
  if (!documentId || !DOCUMENT_ID_PATTERN.test(documentId)) {
    return invalidId("Invalid document ID");
  }
  if (!identity) {
    return unauthorized();
  }

  let deletedDocument: Awaited<ReturnType<typeof DocumentModel.deleteDocument>>;
  try {
    await assertDocumentAccess(identity, documentId, "delete");
    deletedDocument = await DocumentModel.deleteDocument(documentId);
  } catch (error) {
    if (error instanceof ResourceNotFoundError) {
      return notFound();
    }
    console.error("Failed to delete document", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      status: databaseErrorStatus(error),
      json: { error: databaseErrorMessage(error) },
    };
  }
  if (!deletedDocument) {
    return notFound();
  }

  if (deletedDocument.storageKey) {
    try {
      await removeStoredDocument(deletedDocument.storageKey);
    } catch (error) {
      console.error("Document record deleted but original file cleanup failed", {
        documentId,
        storageKey: deletedDocument.storageKey,
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      return {
        status: 500,
        json: {
          error: "Document was deleted, but its original file could not be removed",
        },
      };
    }
  }
  return { status: 204 };
}

export async function uploadDocumentForUser(
  identity: CurrentUserIdentity | undefined,
  request: Request,
): Promise<DocumentHttpResult> {
  if (!identity) {
    return unauthorized();
  }

  let upload: ReceivedUpload | undefined;
  let persisted = false;
  try {
    const received = await receiveMultipartUpload(request);
    upload = received.upload;
    const metadata = parseDocumentMetadata(received.metadata);
    const result = await processDocumentUpload(
      metadata,
      upload,
      identity,
      createEmbeddingProvider(),
    );
    persisted = true;
    return { status: 201, json: result };
  } catch (error) {
    if (upload && !persisted) {
      try {
        await removeUpload(upload);
      } catch (cleanupError) {
        console.error("Failed to clean up a rejected document upload", {
          errorName:
            cleanupError instanceof Error ? cleanupError.name : "UnknownError",
        });
      }
    }
    if (error instanceof DocumentIngestionError) {
      return { status: error.statusCode, json: { error: error.message } };
    }
    if (error instanceof EmbeddingProviderError) {
      console.error("Document embedding failed", {
        kind: error.kind,
        errorName: error.name,
      });
      return {
        status: error.kind === "response" ? 502 : 503,
        json: {
          error:
            error.kind === "configuration"
              ? "Embedding service is not configured"
              : "Embedding service is unavailable",
        },
      };
    }
    console.error("Document upload failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorCode:
        typeof error === "object" && error !== null && "code" in error
          ? error.code
          : undefined,
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    return { status: 500, json: { error: "Document upload failed" } };
  }
}