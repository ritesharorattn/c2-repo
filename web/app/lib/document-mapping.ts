import type { UserRole } from "../auth-context";
import type {
  DocumentCategory,
  KnowledgeDocument,
} from "../data/mock-data";

const categories: DocumentCategory[] = [
  "General",
  "HR",
  "Finance",
  "Engineering",
  "Administration",
];
const roles: UserRole[] = ["Admin", "Engineering", "HR", "Finance"];

export interface UploadedDocumentRecord {
  doc_id: string;
  title: string;
  category: DocumentCategory;
  team: string;
  audience: UserRole | "General";
  date: string;
  version: string;
  status: KnowledgeDocument["status"];
  file_name: string | null;
  can_edit: boolean;
  can_delete: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDocumentCategory(value: unknown): value is DocumentCategory {
  return (
    typeof value === "string" &&
    categories.some((category) => category === value)
  );
}

function isDocumentAudience(value: unknown): value is UserRole | "General" {
  return (
    value === "General" ||
    (typeof value === "string" && roles.some((role) => role === value))
  );
}

function isUploadedDocumentRecord(
  value: unknown,
): value is UploadedDocumentRecord {
  return (
    isRecord(value) &&
    typeof value.doc_id === "string" &&
    typeof value.title === "string" &&
    isDocumentCategory(value.category) &&
    typeof value.team === "string" &&
    isDocumentAudience(value.audience) &&
    typeof value.date === "string" &&
    typeof value.version === "string" &&
    (value.status === "Active" || value.status === "In review") &&
    (typeof value.file_name === "string" || value.file_name === null) &&
    typeof value.can_edit === "boolean" &&
    typeof value.can_delete === "boolean"
  );
}

export function isUploadedDocumentsResponse(
  value: unknown,
): value is { documents: UploadedDocumentRecord[] } {
  return (
    isRecord(value) &&
    Array.isArray(value.documents) &&
    value.documents.every(isUploadedDocumentRecord)
  );
}

function formatUploadedDocumentDate(value: string): string {
  const parsedDate = new Date(`${value}T12:00:00`);
  return Number.isNaN(parsedDate.getTime())
    ? value
    : parsedDate.toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
      });
}

export function toKnowledgeDocument(
  record: UploadedDocumentRecord,
): KnowledgeDocument {
  return {
    id: record.doc_id,
    title: record.title,
    category: record.category,
    audience: record.audience,
    version: record.version,
    lastUpdated: formatUploadedDocumentDate(record.date),
    effectiveDate: formatUploadedDocumentDate(record.date),
    status: record.status,
    fileName: record.file_name ?? undefined,
    isApiUploaded: true,
    canEdit: record.can_edit,
    canDelete: record.can_delete,
    sections: [],
  };
}
