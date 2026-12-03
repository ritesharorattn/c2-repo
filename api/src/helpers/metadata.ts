import type { DocumentMetadata } from "./types";

const DOCUMENT_STATUSES = new Set(["Active", "In review"]);

function isDocumentStatus(value: string): value is DocumentMetadata["status"] {
  return DOCUMENT_STATUSES.has(value);
}

export class DocumentIngestionError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "DocumentIngestionError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIsoDate(value: string): boolean {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number(value.slice(0, 4)) === 0
  ) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function parseDocumentMetadata(value: string): DocumentMetadata {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value) as unknown;
  } catch {
    throw new DocumentIngestionError(400, "Metadata must be valid JSON");
  }

  if (!isRecord(parsed)) {
    throw new DocumentIngestionError(400, "Metadata must be a JSON object");
  }

  const allowedFields = new Set([
    "title",
    "category",
    "date",
    "version",
    "status",
  ]);
  if (Object.keys(parsed).some((field) => !allowedFields.has(field))) {
    throw new DocumentIngestionError(
      400,
      "Metadata contains an unsupported field",
    );
  }

  const { title, category, date, version, status } = parsed;
  if (
    typeof title !== "string" ||
    !title.trim() ||
    title.trim().length > 200 ||
    /[\u0000-\u001f\u007f]/u.test(title) ||
    typeof category !== "string" ||
    !category.trim() ||
    category.trim().length > 100 ||
    /[\u0000-\u001f\u007f]/u.test(category) ||
    typeof date !== "string" ||
    !isIsoDate(date) ||
    typeof version !== "string" ||
    !version.trim() ||
    version.trim().length > 64 ||
    /[\u0000-\u001f\u007f]/u.test(version) ||
    typeof status !== "string" ||
    !isDocumentStatus(status)
  ) {
    throw new DocumentIngestionError(
      400,
      "Metadata requires a title, supported team, valid date, version, and status",
    );
  }

  return {
    title: title.trim(),
    category: category.trim(),
    date,
    version: version.trim(),
    status,
  };
}

export function incrementDocumentVersion(version: string): string {
  const match = /^(\d+)(?:\.([0-9]))?$/u.exec(version);
  if (!match) {
    throw new DocumentIngestionError(
      400,
      "Document version must be numeric (for example, 1.0) to be incremented",
    );
  }

  const major = Number(match[1]);
  const minor = Number(match[2] ?? "0");
  if (
    !Number.isSafeInteger(major) ||
    (minor === 9 && major === Number.MAX_SAFE_INTEGER)
  ) {
    throw new DocumentIngestionError(
      400,
      "Document version is too large to increment",
    );
  }

  return minor === 9 ? `${major + 1}.0` : `${major}.${minor + 1}`;
}
