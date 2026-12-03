export function getDatabaseErrorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return undefined;
}

export function databaseErrorStatus(error: unknown): 503 | 500 {
  const code = getDatabaseErrorCode(error);
  if (code === "42P01" || code === "42703" || code === "3F000") {
    return 503;
  }
  if (code === "ECONNREFUSED" || code === "3D000" || code === "57P03") {
    return 503;
  }
  return 500;
}

export function databaseErrorMessage(error: unknown): string {
  const code = getDatabaseErrorCode(error);
  if (code === "42P01" || code === "42703" || code === "3F000") {
    return "Document database schema is missing or outdated. Apply api/databases/dbSchema.sql.";
  }
  if (code === "ECONNREFUSED" || code === "3D000" || code === "57P03") {
    return "Document database is unavailable. Check the PostgreSQL settings and confirm the database is running.";
  }
  return "Unable to complete the document request";
}