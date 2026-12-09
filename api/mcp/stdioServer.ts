import "dotenv/config";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { getDatabaseErrorCode } from "../src/helpers/httpErrors";
import { createMcpServer } from "./server";

async function main(): Promise<void> {
  if (!process.env.MCP_API_KEY?.trim()) {
    throw new Error("MCP_API_KEY must be configured for the MCP server");
  }
  await createMcpServer().connect(new StdioServerTransport());
}

void main().catch((error: unknown) => {
  console.error("MCP server startup failed", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    errorCode: getDatabaseErrorCode(error),
  });
  process.exitCode = 1;
});
