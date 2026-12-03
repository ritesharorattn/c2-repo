import * as DocumentModel from "../model/documentModel";
import type { CurrentUserIdentity } from "../types/auth";

export type DocumentAction = "view" | "edit" | "delete";

export class ResourceNotFoundError extends Error {
  constructor() {
    super("Not found");
    this.name = "ResourceNotFoundError";
  }
}

export function hasDocumentPermission(
  metadata: DocumentModel.DocumentAccessMetadata | null,
  action: DocumentAction,
): boolean {
  if (!metadata || (action === "view" && metadata.status !== "active")) {
    return false;
  }
  if (action === "view") {
    return metadata.accessScope === "all" || metadata.canView;
  }
  return action === "edit" ? metadata.canEdit : metadata.canDelete;
}

export async function assertDocumentAccess(
  identity: CurrentUserIdentity,
  documentId: string,
  action: DocumentAction = "view",
): Promise<void> {
  const metadata = await DocumentModel.getDocumentAccessMetadata(
    documentId,
    identity.teamId,
  );
  if (!hasDocumentPermission(metadata, action)) {
    throw new ResourceNotFoundError();
  }
}

export async function assertSectionAccess(
  identity: CurrentUserIdentity,
  documentId: string,
  sectionId: string,
): Promise<void> {
  const metadata = await DocumentModel.getSectionAccessMetadata(
    documentId,
    sectionId,
    identity.teamId,
  );
  if (!hasDocumentPermission(metadata, "view")) {
    throw new ResourceNotFoundError();
  }
}
