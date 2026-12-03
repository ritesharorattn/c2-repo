import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, mkdir, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import Busboy from "busboy";
import type { Request } from "express";
import { DocumentIngestionError } from "./metadata";
import type { DocumentFormat } from "./types";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_METADATA_BYTES = 16 * 1024;

function getErrorCode(error: unknown): string | undefined {
  if (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return undefined;
}

export interface ReceivedUpload {
  temporaryPath: string;
  storageKey: string;
  originalFileName: string;
  mimeType: string;
  format: DocumentFormat;
  sha256: string;
  storageRoot: string;
}

function getStorageRoot(): string {
  const configured = process.env.DOCUMENT_STORAGE_DIR;
  return path.resolve(
    configured || path.resolve(__dirname, "../../../.data/document-storage"),
  );
}

async function ensurePrivateDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);
}

function validateUploadType(
  fileName: string,
  mimeType: string,
): { format: DocumentFormat; extension: string } {
  const normalizedName = path.posix.basename(fileName.replace(/\\/gu, "/"));
  const extension = path.extname(normalizedName).toLowerCase();
  const mime = mimeType.toLowerCase();

  if (extension === ".pdf" && mime === "application/pdf") {
    return { format: "pdf", extension };
  }
  if (
    extension === ".docx" &&
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return { format: "docx", extension };
  }
  if (
    [".md", ".markdown"].includes(extension) &&
    ["text/markdown", "text/x-markdown", "text/plain"].includes(mime)
  ) {
    return { format: "markdown", extension };
  }
  throw new DocumentIngestionError(
    415,
    "Only PDF, DOCX, and Markdown files with matching content types are supported",
  );
}

function sanitizeFileName(fileName: string): string {
  const basename = path.posix.basename(fileName.replace(/\\/gu, "/"));
  const sanitized = basename
    .replace(/[\u0000-\u001f\u007f]/gu, "")
    .trim()
    .slice(0, 255);
  if (!sanitized) {
    throw new DocumentIngestionError(
      400,
      "The uploaded file must have a filename",
    );
  }
  return sanitized;
}

async function calculateSha256(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}

export function receiveMultipartUpload(
  request: Request,
): Promise<{ metadata: string; upload: ReceivedUpload }>;
export function receiveMultipartUpload(
  request: Request,
  options: { fileRequired: false },
): Promise<{ metadata: string; upload?: ReceivedUpload }>;
export async function receiveMultipartUpload(
  request: Request,
  options: { fileRequired: boolean } = { fileRequired: true },
): Promise<{ metadata: string; upload?: ReceivedUpload }> {
  const contentType = request.headers["content-type"] ?? "";
  if (!/^multipart\/form-data(?:;|$)/iu.test(contentType)) {
    throw new DocumentIngestionError(
      415,
      "Content-Type must be multipart/form-data",
    );
  }

  const storageRoot = getStorageRoot();
  await ensurePrivateDirectory(storageRoot);

  let metadata: string | undefined;
  let upload: Omit<ReceivedUpload, "sha256"> | undefined;
  let uploadError: DocumentIngestionError | undefined;
  let fileWrite: Promise<void> | undefined;

  let parser: ReturnType<typeof Busboy>;
  try {
    parser = Busboy({
      headers: request.headers,
      limits: {
        fields: 1,
        files: 1,
        parts: 3, // Busboy emits partsLimit when this count is reached.
        fieldSize: MAX_METADATA_BYTES,
        fileSize: MAX_UPLOAD_BYTES,
      },
    });
  } catch {
    throw new DocumentIngestionError(400, "Malformed multipart request");
  }

  const completed = new Promise<void>((resolve, reject) => {
    parser.on("field", (fieldName, value, info) => {
      if (fieldName !== "metadata" || info.valueTruncated) {
        uploadError ??= new DocumentIngestionError(
          info.valueTruncated ? 413 : 400,
          info.valueTruncated
            ? "Document metadata is too large"
            : "Only the metadata form field is supported",
        );
        return;
      }
      metadata = value;
    });

    parser.on("file", (fieldName, file, info) => {
      if (fieldName !== "file" || upload) {
        uploadError ??= new DocumentIngestionError(
          400,
          "Exactly one file form field is required",
        );
        file.resume();
        return;
      }

      let sanitizedName: string;
      let detectedType: ReturnType<typeof validateUploadType>;
      try {
        sanitizedName = sanitizeFileName(info.filename ?? "");
        detectedType = validateUploadType(sanitizedName, info.mimeType);
      } catch (error) {
        uploadError ??=
          error instanceof DocumentIngestionError
            ? error
            : new DocumentIngestionError(400, "Invalid uploaded filename");
        file.resume();
        return;
      }

      const temporaryPath = path.join(storageRoot, `${randomUUID()}.upload`);
      upload = {
        temporaryPath,
        storageRoot,
        storageKey: `${randomUUID()}${detectedType.extension}`,
        originalFileName: sanitizedName,
        mimeType: info.mimeType.toLowerCase(),
        format: detectedType.format,
      };
      file.on("limit", () => {
        uploadError ??= new DocumentIngestionError(
          413,
          "Uploaded file exceeds the 25 MiB size limit",
        );
      });
      fileWrite = pipeline(
        file,
        createWriteStream(temporaryPath, { flags: "wx", mode: 0o600 }),
      ).catch((error: unknown) => {
        uploadError ??= new DocumentIngestionError(
          500,
          `Failed to store the uploaded file: ${error instanceof Error ? error.name : "UnknownError"}`,
        );
      });
    });

    parser.on("fieldsLimit", () => {
      uploadError ??= new DocumentIngestionError(400, "Too many form fields");
    });
    parser.on("filesLimit", () => {
      uploadError ??= new DocumentIngestionError(
        400,
        "Only one file may be uploaded",
      );
    });
    parser.on("partsLimit", () => {
      uploadError ??= new DocumentIngestionError(
        400,
        "Too many multipart fields",
      );
    });
    parser.once("error", reject);
    parser.once("close", resolve);
    request.once("aborted", () => {
      uploadError ??= new DocumentIngestionError(
        400,
        "Upload request was interrupted",
      );
      parser.destroy();
    });
    request.pipe(parser);
  });

  try {
    await completed;
    await fileWrite;
    if (uploadError) {
      throw uploadError;
    }
    if (!metadata || (options.fileRequired && !upload)) {
      throw new DocumentIngestionError(
        400,
        options.fileRequired
          ? "Upload requires a metadata field and one file"
          : "Upload requires a metadata field",
      );
    }
    if (!upload) {
      return { metadata };
    }
    const sha256 = await calculateSha256(upload.temporaryPath);
    return { metadata, upload: { ...upload, sha256 } };
  } catch (error) {
    await fileWrite;
    if (upload?.temporaryPath) {
      try {
        await unlink(upload.temporaryPath);
      } catch (cleanupError) {
        if (getErrorCode(cleanupError) !== "ENOENT") {
          console.error("Failed to remove a partial document upload", {
            errorName:
              cleanupError instanceof Error
                ? cleanupError.name
                : "UnknownError",
          });
        }
      }
    }
    if (error instanceof DocumentIngestionError) {
      throw error;
    }
    throw new DocumentIngestionError(400, "Multipart upload could not be read");
  }
}

export async function finalizeUpload(upload: ReceivedUpload): Promise<void> {
  await rename(
    upload.temporaryPath,
    path.join(upload.storageRoot, upload.storageKey),
  );
}

export async function removeUpload(upload: ReceivedUpload): Promise<void> {
  await Promise.all([
    unlink(upload.temporaryPath).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") {
        throw error;
      }
    }),
    unlink(path.join(upload.storageRoot, upload.storageKey)).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") {
          throw error;
        }
      },
    ),
  ]);
}

export async function removeStoredDocument(storageKey: string): Promise<void> {
  const storageRoot = getStorageRoot();
  const filePath = path.resolve(storageRoot, storageKey);
  if (
    path.basename(storageKey) !== storageKey ||
    !filePath.startsWith(`${storageRoot}${path.sep}`)
  ) {
    throw new Error("Invalid document storage key");
  }

  await unlink(filePath).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") {
      throw error;
    }
  });
}
