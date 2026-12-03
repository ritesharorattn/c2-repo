import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { EmbeddingProviderError } from "../helpers/embeddingProvider";
import {
  databaseErrorMessage,
  databaseErrorStatus,
  getDatabaseErrorCode,
} from "../helpers/httpErrors";
import {
  auditRequest,
  getAuditRequestId,
  setAuditOutcome,
} from "../middleware/auditLogging";
import {
  authenticateAskApiKey,
  authenticateAskSession,
} from "../middleware/askAuthentication";
import { QaProviderError, answerQuestion } from "../service/qaService";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidQuestionBody(body: unknown): body is { question: string } {
  return (
    isRecord(body) &&
    Object.keys(body).length === 1 &&
    Object.hasOwn(body, "question") &&
    typeof body.question === "string" &&
    body.question.trim().length > 0 &&
    body.question.trim().length <= 2_000
  );
}

async function handleAsk(request: Request, response: Response): Promise<void> {
  if (!isValidQuestionBody(request.body)) {
    setAuditOutcome(response, "invalid_request");
    response.status(400).json({
      error: "Body must contain only a non-empty question of at most 2,000 characters",
    });
    return;
  }
  if (!request.currentUser) {
    setAuditOutcome(response, "unauthorized");
    response.status(401).json({ error: "Unauthorized" });
    return;
  }

  try {
    const requestId = getAuditRequestId(response);
    const result = await answerQuestion(
      request.body.question,
      request.currentUser,
      requestId,
    );
    setAuditOutcome(
      response,
      result.status === "answered" ? "success" : "no_evidence",
    );
    response.setHeader("cache-control", "no-store");
    response.status(200).json({
      status: result.status,
      answer: result.answer,
      citations: result.citations,
      requestId,
    });
  } catch (error) {
    if (error instanceof EmbeddingProviderError) {
      setAuditOutcome(response, "error");
      console.error("Authorized retrieval embedding failed", {
        errorName: error.name,
        kind: error.kind,
      });
      response.status(503).json({ error: "Search service is unavailable" });
      return;
    }
    if (error instanceof QaProviderError) {
      setAuditOutcome(response, "error");
      console.error("Authorized QA model call failed", {
        requestId: response.locals.requestId,
        errorName: error.name,
        kind: error.kind,
      });
      response
        .status(error.kind === "response" ? 502 : 503)
        .json({ error: "Answer service is unavailable" });
      return;
    }

    setAuditOutcome(response, "error");
    const errorCode = getDatabaseErrorCode(error);
    console.error("Authorized ask request failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorCode,
    });
    if (!errorCode) {
      response.status(500).json({ error: "Unable to process the question" });
      return;
    }
    response
      .status(databaseErrorStatus(error))
      .json({ error: databaseErrorMessage(error) });
  }
}

function createAskRouter(authenticate: RequestHandler): Router {
  const router = Router();
  router.post(
    "/",
    auditRequest((request) => `POST ${request.baseUrl}`),
    authenticate,
    handleAsk,
  );
  return router;
}

export const askApiKeyRouter = createAskRouter(authenticateAskApiKey);
export const askSessionRouter = createAskRouter(authenticateAskSession);