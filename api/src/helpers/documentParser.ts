import { readFile } from "node:fs/promises";
import mammoth from "mammoth";
import yauzl from "yauzl";
import { buildSections } from "./sectionChunker";
import { DocumentIngestionError } from "./metadata";
import type {
  DocumentBlock,
  DocumentFormat,
  ParsedSection,
} from "./types";

const MAX_EXTRACTED_TEXT_CHARS = 5 * 1024 * 1024;
const MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;

function flushTextBlock(
  blocks: DocumentBlock[],
  lines: string[],
  page: number | undefined,
  isList: boolean,
  preserveLineBreaks = false,
): void {
  const text = lines.join(isList || preserveLineBreaks ? "\n" : " ").trim();
  if (text) {
    blocks.push({ kind: "paragraph", text, page, isList });
  }
  lines.length = 0;
}

function parseMarkdown(text: string): DocumentBlock[] {
  const blocks: DocumentBlock[] = [];
  let lines: string[] = [];
  let listState: boolean | undefined;
  let codeFence: string | undefined;
  const flush = () => {
    if (listState !== undefined) {
      flushTextBlock(
        blocks,
        lines,
        undefined,
        listState,
        codeFence !== undefined,
      );
    }
    listState = undefined;
  };

  for (const line of text.split(/\r?\n/u)) {
    if (codeFence) {
      lines.push(line);
      const closingFence = line.match(/^\s*(`{3,}|~{3,})\s*$/u)?.[1];
      if (
        closingFence &&
        closingFence[0] === codeFence[0] &&
        closingFence.length >= codeFence.length
      ) {
        flushTextBlock(blocks, lines, undefined, false, true);
        listState = undefined;
        codeFence = undefined;
      }
      continue;
    }

    const openingFence = line.match(/^\s*(`{3,}|~{3,})/u)?.[1];
    if (openingFence) {
      flush();
      codeFence = openingFence;
      listState = false;
      lines.push(line);
      continue;
    }

    const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/u);
    if (heading) {
      flush();
      blocks.push({
        kind: "heading",
        text: heading[2],
        level: heading[1].length,
      });
      continue;
    }

    if (!line.trim()) {
      flush();
      continue;
    }

    const isList = /^\s*(?:[-*+]|\d+[.)])\s+/u.test(line);
    if (listState !== undefined && listState !== isList) {
      flush();
    }
    listState = isList;
    lines.push(line.trim());
  }
  flush();
  return blocks;
}

function looksLikePlainTextHeading(line: string): boolean {
  const text = line.trim();
  if (text.length < 3 || text.length > 120 || /[.!?]$/u.test(text)) {
    return false;
  }
  const numbered = /^\d+(?:\.\d+)*[.)]?\s+\S/u.test(text);
  const letters = text.match(/\p{L}/gu) ?? [];
  const uppercase = text.match(/\p{Lu}/gu) ?? [];
  const allCaps = letters.length >= 3 && uppercase.length / letters.length > 0.75;
  const titleLike =
    /^[A-Z][\p{L}\p{N}&/(),'’ -]*$/u.test(text) &&
    text.split(/\s+/u).length <= 12;
  return numbered || allCaps || titleLike;
}

function parsePlainTextPage(text: string, page: number): DocumentBlock[] {
  const blocks: DocumentBlock[] = [];
  let lines: string[] = [];
  let listState: boolean | undefined;
  const flush = () => {
    if (listState !== undefined) {
      flushTextBlock(blocks, lines, page, listState);
    }
    listState = undefined;
  };

  for (const line of text.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
      continue;
    }
    if (looksLikePlainTextHeading(trimmed)) {
      flush();
      const numbered = trimmed.match(/^(\d+(?:\.\d+)*)/u);
      blocks.push({
        kind: "heading",
        text: trimmed,
        level: numbered ? Math.min(numbered[1].split(".").length, 6) : 1,
        page,
      });
      continue;
    }

    const isList = /^\s*(?:[-*+]|\d+[.)])\s+/u.test(line);
    if (listState !== undefined && listState !== isList) {
      flush();
    }
    listState = isList;
    lines.push(trimmed);
  }
  flush();
  return blocks;
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/gu, (_match, decimal: string) =>
      String.fromCodePoint(Number(decimal)),
    )
    .replace(/&#x([0-9a-f]+);/giu, (_match, hexadecimal: string) =>
      String.fromCodePoint(Number.parseInt(hexadecimal, 16)),
    );
}

function parseDocxHtml(html: string): DocumentBlock[] {
  const blocks: DocumentBlock[] = [];
  const blockPattern = /<(h[1-6]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/giu;
  for (const match of html.matchAll(blockPattern)) {
    const tag = match[1].toLowerCase();
    const text = decodeHtmlEntities(
      match[2].replace(/<[^>]*>/gu, " ").replace(/\s+/gu, " "),
    ).trim();
    if (!text) {
      continue;
    }
    if (tag.startsWith("h")) {
      blocks.push({
        kind: "heading",
        text,
        level: Number(tag.slice(1)),
      });
      continue;
    }

    const isList = tag === "li";
    const previous = blocks[blocks.length - 1];
    if (isList && previous?.kind === "paragraph" && previous.isList) {
      previous.text += `\n${text}`;
    } else {
      blocks.push({ kind: "paragraph", text, isList });
    }
  }
  return blocks;
}

async function extractPdfPages(filePath: string): Promise<DocumentBlock[]> {
  const buffer = await readFile(filePath);
  if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new DocumentIngestionError(400, "Uploaded file is not a valid PDF");
  }

  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });

  try {
    const pdf = await loadingTask.promise.catch(() => {
      throw new DocumentIngestionError(400, "The PDF file could not be parsed");
    });
    const blocks: DocumentBlock[] = [];
    let extractedTextLength = 0;
    if (pdf.numPages > 5_000) {
      throw new DocumentIngestionError(413, "The PDF contains too many pages");
    }
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      let pageText = "";
      for (const item of content.items) {
        if ("str" in item) {
          pageText += `${item.str}${item.hasEOL ? "\n" : " "}`;
          extractedTextLength += item.str.length;
          if (extractedTextLength > MAX_EXTRACTED_TEXT_CHARS) {
            throw new DocumentIngestionError(
              413,
              "Extracted document text exceeds the processing limit",
            );
          }
        }
      }
      blocks.push(...parsePlainTextPage(pageText, pageNumber));
      page.cleanup();
    }
    if (blocks.length === 0) {
      throw new DocumentIngestionError(
        400,
        "The PDF does not contain extractable text",
      );
    }
    return blocks;
  } catch (error) {
    if (error instanceof DocumentIngestionError) {
      throw error;
    }
    throw new DocumentIngestionError(400, "The PDF file could not be parsed");
  } finally {
    await loadingTask.destroy();
  }
}

function validateDocxArchive(filePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    yauzl.open(
      filePath,
      { lazyEntries: true, validateEntrySizes: true },
      (error, archive) => {
        if (error || !archive) {
          reject(new DocumentIngestionError(400, "The DOCX archive is invalid"));
          return;
        }

        let entryCount = 0;
        let totalUncompressedBytes = 0;
        let hasDocumentXml = false;
        let settled = false;
        const fail = (message: string) => {
          if (settled) {
            return;
          }
          settled = true;
          archive.close();
          reject(new DocumentIngestionError(400, message));
        };

        archive.on("entry", (entry) => {
          entryCount += 1;
          totalUncompressedBytes += entry.uncompressedSize;
          const unsafePath = entry.fileName
            .replace(/\\/gu, "/")
            .split("/")
            .includes("..");
          const compressionRatio =
            entry.compressedSize === 0
              ? entry.uncompressedSize > 0
                ? Number.POSITIVE_INFINITY
                : 1
              : entry.uncompressedSize / entry.compressedSize;
          if (
            unsafePath ||
            entryCount > 10_000 ||
            totalUncompressedBytes > MAX_DOCX_UNCOMPRESSED_BYTES ||
            compressionRatio > 1_000
          ) {
            fail("The DOCX archive exceeds safe processing limits");
            return;
          }
          if (entry.fileName === "word/document.xml") {
            hasDocumentXml = true;
          }
          archive.readEntry();
        });
        archive.once("error", () => fail("The DOCX archive could not be read"));
        archive.once("end", () => {
          if (settled) {
            return;
          }
          settled = true;
          if (hasDocumentXml) {
            resolve();
          } else {
            reject(
              new DocumentIngestionError(400, "The DOCX document body is missing"),
            );
          }
        });
        archive.readEntry();
      },
    );
  });
}

async function extractDocx(filePath: string): Promise<DocumentBlock[]> {
  const buffer = await readFile(filePath);
  if (buffer.subarray(0, 4).toString("hex") !== "504b0304") {
    throw new DocumentIngestionError(400, "Uploaded file is not a valid DOCX");
  }
  await validateDocxArchive(filePath);
  try {
    const result = await mammoth.convertToHtml({ buffer });
    const blocks = parseDocxHtml(result.value);
    if (
      blocks.reduce((length, block) => length + block.text.length, 0) >
      MAX_EXTRACTED_TEXT_CHARS
    ) {
      throw new DocumentIngestionError(
        413,
        "Extracted document text exceeds the processing limit",
      );
    }
    if (blocks.length === 0) {
      throw new DocumentIngestionError(
        400,
        "The DOCX does not contain extractable text",
      );
    }
    return blocks;
  } catch (error) {
    if (error instanceof DocumentIngestionError) {
      throw error;
    }
    throw new DocumentIngestionError(400, "The DOCX file could not be parsed");
  }
}

async function extractMarkdown(filePath: string): Promise<DocumentBlock[]> {
  const buffer = await readFile(filePath);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new DocumentIngestionError(
      400,
      "Markdown files must contain valid UTF-8 text",
    );
  }
  if (text.length > MAX_EXTRACTED_TEXT_CHARS) {
    throw new DocumentIngestionError(
      413,
      "Extracted document text exceeds the processing limit",
    );
  }

  const blocks = parseMarkdown(text);
  if (blocks.length === 0) {
    throw new DocumentIngestionError(
      400,
      "The Markdown file does not contain extractable text",
    );
  }
  return blocks;
}

export async function parseDocument(
  filePath: string,
  format: DocumentFormat,
): Promise<ParsedSection[]> {
  let blocks: DocumentBlock[];
  switch (format) {
    case "pdf":
      blocks = await extractPdfPages(filePath);
      break;
    case "docx":
      blocks = await extractDocx(filePath);
      break;
    case "markdown":
      blocks = await extractMarkdown(filePath);
      break;
  }

  const sections = buildSections(blocks);
  if (sections.length === 0) {
    throw new DocumentIngestionError(
      400,
      "The document does not contain extractable sections",
    );
  }
  return sections;
}
