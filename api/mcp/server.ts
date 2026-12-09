import "dotenv/config";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { EmbeddingProviderError } from "../src/helpers/embeddingProvider";
import { getDatabaseErrorCode } from "../src/helpers/httpErrors";
import * as DocumentModel from "../src/model/documentModel";
import { authenticateApiKey } from "../src/service/apiKeyService";
import * as AuditService from "../src/service/auditService";
import {
  assertSectionAccess,
  ResourceNotFoundError,
} from "../src/service/accessControl";
import * as RetrievalService from "../src/service/retrievalService";
import type { CurrentUserIdentity } from "../src/types/auth";

const DOCUMENT_ID_PATTERN =
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;

interface ToolOperationResult {
  data: unknown;
  outcome?: "no_evidence";
}

class InvalidToolArgumentsError extends Error {
  constructor() {
    super("Invalid tool arguments");
    this.name = "InvalidToolArgumentsError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyFields(
  value: unknown,
  fields: readonly string[],
): value is Record<string, unknown> {
  return (
    isRecord(value) && Object.keys(value).every((key) => fields.includes(key))
  );
}

function textResult(data: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data) }],
  };
}

function errorResult(message: string): CallToolResult {
  return {
    content: [{ type: "text", text: message }],
    isError: true,
  };
}

async function runAuditedTool(
  toolName: string,
  args: unknown,
  apiKey: string | undefined,
  authenticatedIdentity: CurrentUserIdentity | undefined,
  operation: (identity: CurrentUserIdentity) => Promise<ToolOperationResult>,
): Promise<CallToolResult> {
  const requestId = randomUUID();
  const startedAt = performance.now();
  const auditQuery = JSON.stringify(args);
  let identity = authenticatedIdentity;
  let outcome: AuditService.AuditOutcome = "error";
  let result: CallToolResult;

  try {
    identity ??= apiKey
      ? (await authenticateApiKey(apiKey)) ?? undefined
      : undefined;
    if (!identity) {
      outcome = "unauthorized";
      result = errorResult("Unauthorized");
    } else {
      const operationResult = await operation(identity);
      outcome = operationResult.outcome ?? "success";
      result = textResult(operationResult.data);
    }
  } catch (error) {
    if (error instanceof ResourceNotFoundError) {
      outcome = "not_found";
      result = errorResult("Not found");
    } else if (error instanceof InvalidToolArgumentsError) {
      outcome = "invalid_request";
      result = errorResult("Invalid tool arguments");
    } else {
      console.error("MCP tool execution failed", {
        requestId,
        toolName,
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorCode: getDatabaseErrorCode(error),
      });
      result = errorResult(
        error instanceof EmbeddingProviderError
          ? "Search service is unavailable"
          : "Tool execution failed",
      );
    }
  }

  try {
    await AuditService.recordAuditEvent({
      requestId,
      identity,
      toolName,
      query: auditQuery,
      outcome,
      durationMs: performance.now() - startedAt,
    });
  } catch (error) {
    console.error("MCP audit log persistence failed", {
      requestId,
      toolName,
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorCode: getDatabaseErrorCode(error),
    });
    return errorResult("Audit logging failed; the tool result was withheld");
  }

  return result;
}

export function createMcpServer(
  apiKey = process.env.MCP_API_KEY?.trim(),
  authenticatedIdentity?: CurrentUserIdentity,
): McpServer {
  const server = new McpServer(
    { name: "secure-knowledge-assistant", version: "1.0.0" },
    { maxToolInputElements: 100 },
  );

  server.registerTool(
    "search_knowledge",
    {
      description:
        "Search authorized document chunks. Authorization scope comes from the authenticated API key.",
      inputSchema: z.object({ query: z.unknown() }).passthrough(),
    },
    async (args) =>
      runAuditedTool(
        "search_knowledge",
        args,
        apiKey,
        authenticatedIdentity,
        async (identity) => {
          if (
            !hasOnlyFields(args, ["query"]) ||
            typeof args.query !== "string" ||
            args.query.trim().length === 0 ||
            args.query.trim().length > 2_000
          ) {
            throw new InvalidToolArgumentsError();
          }
          const results = await RetrievalService.searchAuthorized(
            args.query,
            identity,
          );
          return {
            outcome: results.length === 0 ? "no_evidence" : undefined,
            data: {
              results: results.slice(0, 5).map((result) => ({
                documentId: result.documentId,
                documentTitle: result.documentTitle,
                category: result.category,
                sectionId: result.sectionId,
                sectionTitle: result.sectionTitle,
                headingPath: result.headingPath,
                content: result.content,
                version: result.version,
                date: result.date,
                pageStart: result.pageStart,
                pageEnd: result.pageEnd,
                similarity: result.similarity,
                rerankScore: result.rerankScore,
              })),
            },
          };
        },
      ),
  );

  server.registerTool(
    "get_document_section",
    {
      description:
        "Get a document section when the API key's team is authorized to view it.",
      inputSchema: z
        .object({
          documentId: z.unknown(),
          sectionId: z.unknown(),
        })
        .passthrough(),
    },
    async (args) =>
      runAuditedTool(
        "get_document_section",
        args,
        apiKey,
        authenticatedIdentity,
        async (identity) => {
          if (
            !hasOnlyFields(args, ["documentId", "sectionId"]) ||
            typeof args.documentId !== "string" ||
            typeof args.sectionId !== "string" ||
            !DOCUMENT_ID_PATTERN.test(args.documentId) ||
            !DOCUMENT_ID_PATTERN.test(args.sectionId)
          ) {
            throw new InvalidToolArgumentsError();
          }
          await assertSectionAccess(identity, args.documentId, args.sectionId);
          const section = await DocumentModel.getSection(
            args.documentId,
            args.sectionId,
          );
          if (!section) {
            throw new ResourceNotFoundError();
          }
          return { data: section };
        },
      ),
  );

  server.registerTool(
    "list_sources",
    {
      description:
        "List sources visible to the team authorized by the API key.",
      inputSchema: z.object({}).passthrough(),
    },
    async (args) =>
      runAuditedTool(
        "list_sources",
        args,
        apiKey,
        authenticatedIdentity,
        async (identity) => {
          if (!hasOnlyFields(args, [])) {
            throw new InvalidToolArgumentsError();
          }
          const documents = await DocumentModel.listDocuments(identity.teamId);
          return {
            data: {
              sources: documents.map((document) => ({
                documentId: document.doc_id,
                title: document.title,
                category: document.category,
                audience: document.audience,
                version: document.version,
                date: document.date,
                status: document.status,
              })),
            },
          };
        },
      ),
  );

  return server;
}
