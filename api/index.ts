import "dotenv/config";
import express, { type ErrorRequestHandler } from "express";
import { mountMcpHttpEndpoint } from "./mcp/http";
import controller from "./src/index";

const port = Number(process.env.PORT ?? 4000);
const host = process.env.API_HOST ?? "127.0.0.1";
const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
const app = express();

app.use((request, response, next) => {
  const origin = request.get("origin");
  if (origin && origin !== webOrigin) {
    response.status(403).json({ error: "Cross-origin request not allowed" });
    return;
  }

  if (origin) {
    response.setHeader("Access-Control-Allow-Origin", webOrigin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Access-Control-Allow-Credentials", "true");
    response.setHeader(
      "Access-Control-Allow-Methods",
      "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    );
    response.setHeader(
      "Access-Control-Allow-Headers",
      [
        "Authorization",
        "X-API-Key",
        "Content-Type",
        "Accept",
        "MCP-Protocol-Version",
        "MCP-Session-Id",
        "Last-Event-ID",
      ].join(", "),
    );
    response.setHeader(
      "Access-Control-Expose-Headers",
      "MCP-Protocol-Version, MCP-Session-Id",
    );
  }

  if (request.method === "OPTIONS") {
    response.status(204).end();
    return;
  }
  next();
});

const mcpEndpoint = mountMcpHttpEndpoint(app);

app.use(express.json({ limit: "16kb" }));
app.use(controller);

app.use((_request, response) => {
  response.status(404).json({ error: "Not found" });
});

const handleError: ErrorRequestHandler = (error, _request, response, next) => {
  console.error("API request failed", {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });

  if (response.headersSent) {
    next(error);
    return;
  }

  response.status(500).json({ error: "Internal server error" });
};

app.use(handleError);

let httpServer: ReturnType<typeof app.listen> | undefined;

function shutdown(): void {
  void mcpEndpoint.close().catch((error: unknown) => {
    console.error("Failed to close MCP server cleanly", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    process.exitCode = 1;
  });
  httpServer?.close((serverError) => {
    if (serverError) {
      console.error("Failed to close API server cleanly", serverError);
      process.exitCode = 1;
    }
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

async function start(): Promise<void> {
  httpServer = app.listen(port, host, () => {
    console.log(`API listening on ${host}:${port}`);
  });
}

void start().catch((error: unknown) => {
  console.error("API server startup failed", {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  process.exitCode = 1;
});