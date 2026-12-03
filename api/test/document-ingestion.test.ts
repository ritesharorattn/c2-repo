import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import express from "express";
import {
  chunkSection,
  estimateTokens,
} from "../src/helpers/sectionChunker";
import {
  receiveMultipartUpload,
  removeUpload,
} from "../src/helpers/fileStorage";
import {
  DocumentIngestionError,
  incrementDocumentVersion,
  parseDocumentMetadata,
} from "../src/helpers/metadata";
import { parseDocument } from "../src/helpers/documentParser";
import {
  EmbeddingProviderError,
  generateEmbeddings,
} from "../src/helpers/embeddingProvider";
import type { ParsedSection } from "../src/helpers/types";
import { rerankCandidates } from "../src/service/retrievalService";
import type { RelevantDocumentChunk } from "../src/model/documentModel";

test("metadata validation accepts a non-empty category and document statuses", () => {
  assert.deepEqual(
    parseDocumentMetadata(
      JSON.stringify({
        title: "Employee handbook",
        category: "People Operations",
        date: "2026-10-01",
        version: "2.1",
        status: "Active",
      }),
    ),
    {
      title: "Employee handbook",
      category: "People Operations",
      date: "2026-10-01",
      version: "2.1",
      status: "Active",
    },
  );
});

test("metadata validation rejects invalid metadata and team overrides", () => {
  for (const metadata of [
    {
      title: "Doc",
      category: "",
      date: "2026-01-01",
      version: "1",
      status: "Active",
    },
    {
      title: "Doc",
      category: "HR",
      date: "2026-01-01",
      version: "1",
      status: "Draft",
    },
    {
      title: "Doc",
      category: "HR",
      date: "2026-02-30",
      version: "1",
      status: "Active",
    },
    {
      title: "Doc",
      category: "HR",
      date: "2026-01-01",
      version: "1",
      status: "Active",
      teamId: "00000000-0000-4000-8000-000000000001",
    },
  ]) {
    assert.throws(
      () => parseDocumentMetadata(JSON.stringify(metadata)),
      DocumentIngestionError,
    );
  }
});

test("document versions increment by one minor version and roll over", () => {
  assert.equal(incrementDocumentVersion("1.0"), "1.1");
  assert.equal(incrementDocumentVersion("1.9"), "2.0");
  assert.throws(() => incrementDocumentVersion("release-1"), DocumentIngestionError);
});

test("multipart upload accepts its metadata and file parts", async () => {
  const storageDirectory = await mkdtemp(
    path.join(tmpdir(), "document-upload-"),
  );
  const previousStorageDirectory = process.env.DOCUMENT_STORAGE_DIR;
  process.env.DOCUMENT_STORAGE_DIR = storageDirectory;

  const app = express();
  app.post("/", async (request, response) => {
    try {
      const received = await receiveMultipartUpload(request);
      await removeUpload(received.upload);
      response.status(200).json({ metadata: received.metadata });
    } catch (error) {
      response
        .status(error instanceof DocumentIngestionError ? error.statusCode : 500)
        .json({
          error: error instanceof Error ? error.message : "Upload failed",
        });
    }
  });
  app.patch("/", async (request, response) => {
    try {
      const received = await receiveMultipartUpload(request, {
        fileRequired: false,
      });
      response.status(200).json({
        metadata: received.metadata,
        hasFile: Boolean(received.upload),
      });
    } catch (error) {
      response
        .status(error instanceof DocumentIngestionError ? error.statusCode : 500)
        .json({
          error: error instanceof Error ? error.message : "Upload failed",
        });
    }
  });
  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const address = server.address();
    assert.ok(address && typeof address !== "string");

    const form = new FormData();
    const metadata = JSON.stringify({ title: "Employee handbook" });
    form.append("metadata", metadata);
    form.append(
      "file",
      new Blob(["# Handbook"], { type: "text/markdown" }),
      "handbook.md",
    );

    const response = await fetch(`http://127.0.0.1:${address.port}/`, {
      method: "POST",
      body: form,
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { metadata });

    const metadataOnlyForm = new FormData();
    metadataOnlyForm.append("metadata", metadata);
    const metadataOnlyResponse = await fetch(
      `http://127.0.0.1:${address.port}/`,
      { method: "PATCH", body: metadataOnlyForm },
    );
    assert.equal(metadataOnlyResponse.status, 200);
    assert.deepEqual(await metadataOnlyResponse.json(), {
      metadata,
      hasFile: false,
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (previousStorageDirectory === undefined) {
      delete process.env.DOCUMENT_STORAGE_DIR;
    } else {
      process.env.DOCUMENT_STORAGE_DIR = previousStorageDirectory;
    }
    await rm(storageDirectory, { recursive: true, force: true });
  }
});

test("Markdown extraction preserves heading hierarchy and list paragraphs", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "document-ingestion-"));
  const filePath = path.join(directory, "policy.md");
  try {
    await writeFile(
      filePath,
      [
        "Introductory paragraph.",
        "",
        "# Policies",
        "## Leave",
        "Submit requests before taking time away.",
        "",
        "- Check your balance",
        "- Ask your manager",
        "",
        "```md",
        "# This is code, not a heading",
        "```",
      ].join("\n"),
    );

    const sections = await parseDocument(filePath, "markdown");
    assert.deepEqual(
      sections.map(({ headingPath }) => headingPath),
      [["Introduction"], ["Policies", "Leave"]],
    );
    assert.equal(
      sections[1].paragraphs.at(-2)?.text,
      "- Check your balance\n- Ask your manager",
    );
    assert.match(
      sections[1].paragraphs.at(-1)?.text ?? "",
      /# This is code, not a heading/u,
    );
    assert.equal(sections[1].pageStart, null);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("chunking keeps small sections intact and caps oversized chunks", () => {
  const smallSection: ParsedSection = {
    heading: "Overview",
    headingPath: ["Guide", "Overview"],
    paragraphs: [{ text: "A short section.", page: 2, isList: false }],
    content: "A short section.",
    pageStart: 2,
    pageEnd: 2,
  };
  assert.equal(chunkSection(smallSection).length, 1);
  assert.deepEqual(
    chunkSection(smallSection)[0].headingPath,
    ["Guide", "Overview"],
  );
  assert.equal(chunkSection(smallSection)[0].pageStart, 2);

  const longText = Array.from(
    { length: 60 },
    (_, index) => `Sentence ${index + 1} contains several useful words for context.`,
  ).join(" ");
  const largeSection: ParsedSection = {
    ...smallSection,
    paragraphs: [{ text: longText, page: 3, isList: false }],
    content: longText,
    pageStart: 3,
    pageEnd: 3,
  };
  const chunks = chunkSection(largeSection);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.tokenCount <= 700));
  assert.ok(
    chunks.every((chunk) => chunk.pageStart === 3 && chunk.pageEnd === 3),
  );
  const sentenceNumbers = chunks
    .flatMap((chunk) => [...chunk.content.matchAll(/Sentence (\d+)/gu)])
    .map((match) => Number(match[1]));
  assert.deepEqual(
    sentenceNumbers,
    Array.from({ length: 60 }, (_, index) => index + 1),
  );
  assert.ok(chunks.every((chunk) => chunk.tokenCount === estimateTokens(chunk.content)));
});

test("embedding output fits the pgvector HNSW index dimension limit", async () => {
  const provider = {
    model: "test",
    async embed(texts: string[]) {
      return texts.map(() => Array.from({ length: 768 }, () => 0));
    },
  };
  const [embedding] = await generateEmbeddings(provider, ["test"]);
  assert.equal(embedding.length, 1_536);
  assert.ok(embedding.every((component) => component === 0));

  const oversizedProvider = {
    ...provider,
    async embed(texts: string[]) {
      return texts.map(() => Array.from({ length: 1_537 }, () => 0));
    },
  };
  await assert.rejects(
    generateEmbeddings(oversizedProvider, ["test"]),
    EmbeddingProviderError,
  );
});

test("retrieval reranking uses keyword overlap and removes weak candidates", () => {
  const candidate = (
    chunkId: string,
    similarity: number,
    content: string,
  ): RelevantDocumentChunk => ({
    chunkId,
    documentId: `document-${chunkId}`,
    documentTitle: "Company handbook",
    category: "HR",
    team: "HR",
    audience: "HR",
    sectionId: `section-${chunkId}`,
    sectionTitle: "Employee information",
    headingPath: ["Company handbook", "Employee information"],
    content,
    version: "1.0",
    date: "2026-01-01",
    pageStart: null,
    pageEnd: null,
    similarity,
  });
  const candidates = [
    candidate("vector-first", 0.6, "General details about company policies."),
    candidate("keyword-first", 0.48, "Annual leave policy and eligibility."),
    candidate("weak", 0.2, "Annual leave policy and eligibility."),
  ];

  const ranked = rerankCandidates(
    candidates,
    "What is the annual leave policy?",
    0.4,
  );

  assert.deepEqual(
    ranked.map(({ chunkId }) => chunkId),
    ["keyword-first", "vector-first"],
  );
});
