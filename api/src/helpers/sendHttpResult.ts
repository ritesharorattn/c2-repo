import type { Response } from "express";
import type { DocumentHttpResult } from "../service/documentHttpService";

export function sendDocumentHttpResult(
  response: Response,
  result: DocumentHttpResult,
): void {
  if (result.status === 204 && !("json" in result)) {
    response.status(204).end();
    return;
  }
  if ("json" in result) {
    if (result.noStore) {
      response.setHeader("cache-control", "no-store");
    }
    response.status(result.status).json(result.json);
  }
}