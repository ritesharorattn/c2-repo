import type {
  DocumentBlock,
  DocumentChunk,
  DocumentParagraph,
  ParsedSection,
} from "./types";

const TARGET_TOKENS = 500;
const MAX_TOKENS = 700;

export function estimateTokens(text: string): number {
  const lexicalTokens = text.match(/[\p{L}\p{N}_]+|[^\s]/gu)?.length ?? 0;
  return Math.max(lexicalTokens, Math.ceil(text.length / 4));
}

export function buildSections(blocks: DocumentBlock[]): ParsedSection[] {
  const sections: ParsedSection[] = [];
  const headingStack: string[] = [];
  let paragraphs: DocumentParagraph[] = [];
  let sectionPath: string[] = [];
  let sectionHeadingPage: number | null = null;

  const flushSection = () => {
    if (paragraphs.length === 0) {
      return;
    }

    const pages = paragraphs
      .map((paragraph) => paragraph.page)
      .filter((page): page is number => page !== null);
    if (sectionHeadingPage !== null) {
      pages.push(sectionHeadingPage);
    }
    const headingPath = sectionPath.length > 0 ? sectionPath : ["Introduction"];
    sections.push({
      heading: headingPath[headingPath.length - 1],
      headingPath,
      paragraphs,
      content: paragraphs.map((paragraph) => paragraph.text).join("\n\n"),
      pageStart: pages.length > 0 ? Math.min(...pages) : null,
      pageEnd: pages.length > 0 ? Math.max(...pages) : null,
    });
    paragraphs = [];
  };

  for (const block of blocks) {
    const text = block.text.trim();
    if (!text) {
      continue;
    }

    if (block.kind === "heading") {
      flushSection();
      const level = Math.min(Math.max(block.level ?? 1, 1), 6);
      headingStack.splice(level - 1);
      headingStack[level - 1] = text;
      sectionPath = headingStack
        .slice(0, level)
        .filter((heading) => typeof heading === "string");
      sectionHeadingPage = block.page ?? null;
      continue;
    }

    if (sectionPath.length === 0) {
      sectionPath = ["Introduction"];
    }
    paragraphs.push({
      text,
      page: block.page ?? null,
      isList: block.isList ?? false,
    });
  }

  flushSection();
  return sections;
}

function packUnits(units: string[], page: number | null, isList: boolean) {
  const packed: DocumentParagraph[] = [];
  let current = "";

  for (const unit of units) {
    const candidate = current ? `${current}${isList ? "\n" : " "}${unit}` : unit;
    if (current && estimateTokens(candidate) > TARGET_TOKENS) {
      packed.push({ text: current, page, isList });
      current = unit;
    } else {
      current = candidate;
    }
  }
  if (current) {
    packed.push({ text: current, page, isList });
  }
  return packed;
}

function splitLongText(
  text: string,
  page: number | null,
  isList: boolean,
): DocumentParagraph[] {
  const sentences = text.split(/(?<=[.!?])\s+/u).filter(Boolean);
  if (sentences.length > 1) {
    const boundedSentences = sentences.flatMap((sentence) =>
      estimateTokens(sentence) > MAX_TOKENS
        ? splitLongText(sentence, page, isList).map((part) => part.text)
        : [sentence],
    );
    return packUnits(boundedSentences, page, isList);
  }
  if (estimateTokens(text) <= MAX_TOKENS) {
    return [{ text, page, isList }];
  }

  const words = text.split(/\s+/u);
  const packed: DocumentParagraph[] = [];
  let current = "";
  for (const word of words) {
    if (estimateTokens(word) > MAX_TOKENS) {
      if (current) {
        packed.push({ text: current, page, isList });
        current = "";
      }
      let offset = 0;
      while (offset < word.length) {
        const part = Array.from(word)
          .slice(offset, offset + TARGET_TOKENS * 4)
          .join("");
        packed.push({ text: part, page, isList });
        offset += TARGET_TOKENS * 4;
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (current && estimateTokens(candidate) > TARGET_TOKENS) {
      packed.push({ text: current, page, isList });
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) {
    packed.push({ text: current, page, isList });
  }
  return packed;
}

function splitParagraph(paragraph: DocumentParagraph): DocumentParagraph[] {
  const tokenCount = estimateTokens(paragraph.text);
  if (
    tokenCount <= TARGET_TOKENS ||
    (paragraph.isList && tokenCount <= MAX_TOKENS)
  ) {
    return [paragraph];
  }

  if (paragraph.isList) {
    const items = paragraph.text.split(/\n/u).filter(Boolean);
    if (items.length > 1) {
      const result: DocumentParagraph[] = [];
      let group: string[] = [];
      for (const item of items) {
        const candidate = [...group, item].join("\n");
        if (group.length > 0 && estimateTokens(candidate) > TARGET_TOKENS) {
          result.push({
            text: group.join("\n"),
            page: paragraph.page,
            isList: true,
          });
          group = [item];
        } else {
          group.push(item);
        }
      }
      if (group.length > 0) {
        result.push({
          text: group.join("\n"),
          page: paragraph.page,
          isList: true,
        });
      }
      return result.flatMap((item) =>
        estimateTokens(item.text) > MAX_TOKENS
          ? splitLongText(item.text, item.page, item.isList)
          : [item],
      );
    }
  }

  return splitLongText(paragraph.text, paragraph.page, paragraph.isList);
}

export function chunkSection(section: ParsedSection): DocumentChunk[] {
  if (!section.content.trim()) {
    return [];
  }
  const sectionTokenCount = estimateTokens(section.content);
  if (sectionTokenCount <= MAX_TOKENS) {
    return [
      {
        content: section.content,
        headingPath: section.headingPath,
        pageStart: section.pageStart,
        pageEnd: section.pageEnd,
        tokenCount: sectionTokenCount,
      },
    ];
  }

  const paragraphs = section.paragraphs.flatMap(splitParagraph);
  const chunks: DocumentChunk[] = [];
  let current: DocumentParagraph[] = [];

  const flush = (isFinal = false) => {
    if (current.length === 0) {
      return;
    }
    const content = current.map((paragraph) => paragraph.text).join("\n\n");
    const pages = current
      .map((paragraph) => paragraph.page)
      .filter((page): page is number => page !== null);
    if (chunks.length === 0 && section.pageStart !== null) {
      pages.push(section.pageStart);
    }
    if (isFinal && section.pageEnd !== null) {
      pages.push(section.pageEnd);
    }
    const tokenCount = estimateTokens(content);
    if (tokenCount > MAX_TOKENS) {
      throw new Error("Chunking produced a chunk above the configured token limit");
    }
    chunks.push({
      content,
      headingPath: section.headingPath,
      pageStart: pages.length > 0 ? Math.min(...pages) : null,
      pageEnd: pages.length > 0 ? Math.max(...pages) : null,
      tokenCount,
    });
    current = [];
  };

  for (const paragraph of paragraphs) {
    const candidate = [...current, paragraph]
      .map((item) => item.text)
      .join("\n\n");
    if (current.length > 0 && estimateTokens(candidate) > TARGET_TOKENS) {
      flush();
    }
    current.push(paragraph);
  }
  flush(true);

  return chunks;
}
