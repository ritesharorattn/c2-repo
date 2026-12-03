import assert from "node:assert/strict";
import express from "express";
import { test } from "node:test";
import controller from "../src";
import {
  normalizeQuestion,
  parseGeneratedAnswer,
} from "../src/service/qaService";
import type { RerankedDocumentChunk } from "../src/service/retrievalService";

test("document API requires an authenticated request", async () => {
  const app = express();
  app.use(controller);
  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const address = server.address();
    assert.ok(address && typeof address !== "string");

    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/v1/documents`,
    );
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Unauthorized" });

    const askResponse = await fetch(
      `http://127.0.0.1:${address.port}/api/v1/ask`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: "What is the leave policy?" }),
      },
    );
    assert.equal(askResponse.status, 401);
    assert.deepEqual(await askResponse.json(), { error: "Unauthorized" });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test("Q&A only accepts citations present in retrieved evidence", () => {
  const evidence: RerankedDocumentChunk = {
    chunkId: "chunk-1",
    documentId: "document-1",
    documentTitle: "Employee handbook",
    category: "HR",
    team: "HR",
    audience: "HR",
    sectionId: "section-1",
    sectionTitle: "Annual leave",
    headingPath: ["Employee handbook", "Annual leave"],
    content: "Annual leave policy evidence.",
    version: "1.0",
    date: "2026-01-01",
    pageStart: 2,
    pageEnd: 2,
    similarity: 0.8,
    rerankScore: 0.8,
  };
  const supportedAnswer = parseGeneratedAnswer(
    JSON.stringify({
      status: "answered",
      answer: "The policy provides annual leave.",
      citationSectionIds: ["section-1"],
    }),
    [evidence],
  );
  assert.equal(supportedAnswer.status, "answered");
  assert.deepEqual(supportedAnswer.citationSectionIds, ["section-1"]);

  const unsupportedCitation = parseGeneratedAnswer(
    JSON.stringify({
      status: "answered",
      answer: "The policy provides annual leave.",
      citationSectionIds: ["unretrieved-section"],
    }),
    [evidence],
  );
  assert.equal(unsupportedCitation.status, "unknown");
  assert.equal(unsupportedCitation.answer, "I don't know.");
  assert.equal(normalizeQuestion("  Ａnnual\tleave  "), "Annual leave");
});
