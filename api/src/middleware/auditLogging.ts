import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { Request, RequestHandler, Response } from "express";
import { getDatabaseErrorCode } from "../helpers/httpErrors";
import { recordAuditEvent, type AuditOutcome } from "../service/auditService";

function getAuditQuery(body: unknown): string | null {
  if (typeof body === "string") {
    return body;
  }
  return body === undefined ? null : JSON.stringify(body) ?? null;
}

function isAuditOutcome(value: unknown): value is AuditOutcome {
  return (
    value === "success" ||
    value === "no_evidence" ||
    value === "invalid_request" ||
    value === "unauthorized" ||
    value === "not_found" ||
    value === "error"
  );
}

function inferOutcome(statusCode: number): AuditOutcome {
  if (statusCode >= 200 && statusCode < 300) {
    return "success";
  }
  if (statusCode === 400) {
    return "invalid_request";
  }
  if (statusCode === 401 || statusCode === 403) {
    return "unauthorized";
  }
  if (statusCode === 404) {
    return "not_found";
  }
  return "error";
}

export function setAuditOutcome(
  response: Response,
  outcome: AuditOutcome,
): void {
  response.locals.auditOutcome = outcome;
}

export function getAuditRequestId(response: Response): string {
  const requestId: unknown = response.locals.requestId;
  if (typeof requestId !== "string") {
    throw new Error("Request audit context is missing its request ID");
  }
  return requestId;
}

export function auditRequest(
  toolName: string | ((request: Request) => string),
): RequestHandler {
  return (request: Request, response: Response, next) => {
    const requestId = randomUUID();
    const startedAt = performance.now();
    const auditToolName =
      typeof toolName === "string" ? toolName : toolName(request);
    response.locals.requestId = requestId;
    response.setHeader("x-request-id", requestId);
    response.once("finish", () => {
      const requestedOutcome: unknown = response.locals.auditOutcome;
      const outcome = isAuditOutcome(requestedOutcome)
        ? requestedOutcome
        : inferOutcome(response.statusCode);

      void recordAuditEvent({
        requestId,
        identity: request.currentUser,
        toolName: auditToolName,
        query: getAuditQuery(request.body),
        outcome,
        durationMs: performance.now() - startedAt,
      }).catch((error: unknown) => {
        console.error("API audit log persistence failed", {
          requestId,
          toolName: auditToolName,
          errorName: error instanceof Error ? error.name : "UnknownError",
          errorCode: getDatabaseErrorCode(error),
        });
      });
    });
    next();
  };
}
