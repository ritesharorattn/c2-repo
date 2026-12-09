import assert from "node:assert/strict";
import express from "express";
import { test } from "node:test";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import type { CurrentUserIdentity } from "../src/types/auth";
import { mountMcpHttpEndpoint } from "../mcp/http";

test("Streamable HTTP MCP authenticates and binds sessions to the API key", async () => {
  const app = express();
  const firstKey = `ska_${"a".repeat(43)}`;
  const secondKey = `ska_${"b".repeat(43)}`;
  const identities: Record<string, CurrentUserIdentity> = {
    [firstKey]: {
      userId: "user-1",
      teamId: "team-1",
      apiKeyId: "key-1",
      name: "Test User",
      email: "test@example.com",
      teamName: "Team One",
    },
    [secondKey]: {
      userId: "user-2",
      teamId: "team-2",
      apiKeyId: "key-2",
      name: "Other User",
      email: "other@example.com",
      teamName: "Team Two",
    },
  };
  const mcpEndpoint = mountMcpHttpEndpoint(
    app,
    async (apiKey) => (apiKey ? identities[apiKey] ?? null : null),
  );
  const httpServer = app.listen(0, "127.0.0.1");

  try {
    await new Promise<void>((resolve, reject) => {
      httpServer.once("listening", resolve);
      httpServer.once("error", reject);
    });

    const address = httpServer.address();
    assert.ok(address && typeof address !== "string");
    const endpoint = `http://127.0.0.1:${address.port}/mcp`;
    const requestHeaders = (apiKey: string) => ({
      "x-api-key": apiKey,
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
    });
    const initializeRequest = {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: LATEST_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "test-client", version: "1.0.0" },
      },
    };

    const unauthorizedResponse = await fetch(endpoint, {
      method: "POST",
      headers: requestHeaders("invalid-key"),
      body: JSON.stringify(initializeRequest),
    });
    assert.equal(unauthorizedResponse.status, 401);

    const response = await fetch(endpoint, {
      method: "POST",
      headers: requestHeaders(firstKey),
      body: JSON.stringify(initializeRequest),
    });
    assert.equal(response.status, 200);
    const sessionId = response.headers.get("mcp-session-id");
    assert.ok(sessionId);
    const result = await response.json();
    assert.equal(result.result.serverInfo.name, "secure-knowledge-assistant");

    const otherKeyResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        ...requestHeaders(secondKey),
        "mcp-session-id": sessionId,
        "mcp-protocol-version": LATEST_PROTOCOL_VERSION,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      }),
    });
    assert.equal(otherKeyResponse.status, 401);

    const toolsResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        ...requestHeaders(firstKey),
        "mcp-session-id": sessionId,
        "mcp-protocol-version": LATEST_PROTOCOL_VERSION,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/list",
        params: {},
      }),
    });
    assert.equal(toolsResponse.status, 200);
    const toolsResult = await toolsResponse.json();
    assert.equal(toolsResult.result.tools.length, 3);
  } finally {
    await mcpEndpoint.close();
    await new Promise<void>((resolve, reject) => {
      httpServer.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
