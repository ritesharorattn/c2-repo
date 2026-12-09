import { randomUUID, timingSafeEqual } from "node:crypto";
import type { Express, Request, Response } from "express";
import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { getDatabaseErrorCode } from "../src/helpers/httpErrors";
import { authenticateApiKey } from "../src/service/apiKeyService";
import type { CurrentUserIdentity } from "../src/types/auth";
import { createMcpServer } from "./server";

type ApiKeyAuthenticator = typeof authenticateApiKey;

interface McpSession {
  apiKey: string;
  server: McpServer;
  transport: StreamableHTTPServerTransport;
}

function bearerToken(request: Request): string | undefined {
  const authorization = request.get("authorization");
  return authorization?.match(/^Bearer\s+(.+)$/iu)?.[1]?.trim();
}

function requestApiKey(request: Request): string | undefined {
  const bearer = bearerToken(request);
  const headerKey = request.get("x-api-key")?.trim();
  if (bearer && headerKey && !apiKeysMatch(bearer, headerKey)) {
    return undefined;
  }
  return bearer || headerKey || undefined;
}

function apiKeysMatch(first: string, second: string): boolean {
  const firstBuffer = Buffer.from(first);
  const secondBuffer = Buffer.from(second);
  return (
    firstBuffer.length === secondBuffer.length &&
    timingSafeEqual(firstBuffer, secondBuffer)
  );
}

export function mountMcpHttpEndpoint(
  app: Express,
  authenticate: ApiKeyAuthenticator = authenticateApiKey,
): { close: () => Promise<void> } {
  const sessions = new Map<string, McpSession>();

  app.all(
    "/mcp",
    express.json({ limit: "4mb" }),
    (request: Request, response: Response): void => {
      void handleMcpRequest(request, response).catch((error: unknown) => {
        console.error("MCP HTTP request failed", {
          errorName: error instanceof Error ? error.name : "UnknownError",
          errorCode: getDatabaseErrorCode(error),
        });
        if (!response.headersSent) {
          response.status(500).json({ error: "MCP request failed" });
        }
      });
    },
  );

  async function handleMcpRequest(
    request: Request,
    response: Response,
  ): Promise<void> {
    const apiKey = requestApiKey(request);
    if (!apiKey) {
      response.status(401).json({ error: "Unauthorized" });
      return;
    }

    let identity: CurrentUserIdentity | null;
    try {
      identity = await authenticate(apiKey);
    } catch (error) {
      console.error("MCP API key authentication failed", {
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorCode: getDatabaseErrorCode(error),
      });
      response.status(503).json({
        error: "Authentication service unavailable",
      });
      return;
    }

    if (!identity?.apiKeyId) {
      response.status(401).json({ error: "Unauthorized" });
      return;
    }

    const sessionId = request.get("mcp-session-id");
    if (sessionId) {
      const session = sessions.get(sessionId);
      if (!session) {
        response.status(404).json({ error: "MCP session not found" });
        return;
      }
      if (!apiKeysMatch(session.apiKey, apiKey)) {
        response.status(401).json({ error: "Unauthorized" });
        return;
      }
      await session.transport.handleRequest(request, response, request.body);
      return;
    }

    if (request.method !== "POST" || !isInitializeRequest(request.body)) {
      response.status(400).json({ error: "MCP initialization required" });
      return;
    }

    const mcpServer = createMcpServer(apiKey, identity);
    let session: McpSession;
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      enableJsonResponse: true,
      onsessioninitialized: (newSessionId) => {
        sessions.set(newSessionId, session);
      },
      onsessionclosed: (closedSessionId) => {
        sessions.delete(closedSessionId);
      },
    });
    session = { apiKey, server: mcpServer, transport };

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(request, response, request.body);
    } catch (error) {
      await mcpServer.close();
      throw error;
    }
  }

  return {
    close: async () => {
      await Promise.all(
        [...sessions.values()].map((session) => session.server.close()),
      );
      sessions.clear();
    },
  };
}
