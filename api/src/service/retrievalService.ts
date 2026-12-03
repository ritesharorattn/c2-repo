import {
  createEmbeddingProvider,
  generateEmbeddings,
} from "../helpers/embeddingProvider";
import * as DocumentModel from "../model/documentModel";
import type { CurrentUserIdentity } from "../types/auth";

export interface SearchAuthorizedOptions {
  category?: string;
  candidateLimit?: number;
  minSimilarity?: number;
}

export type RerankedDocumentChunk =
  DocumentModel.RelevantDocumentChunk & { rerankScore: number };

const DEFAULT_CANDIDATE_LIMIT = 10;
const MAX_CANDIDATE_LIMIT = 50;
const DEFAULT_MIN_SIMILARITY = 0.45;
const VECTOR_SCORE_WEIGHT = 0.8;
const KEYWORD_SCORE_WEIGHT = 0.2;
const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "for",
  "how",
  "in",
  "is",
  "of",
  "on",
  "or",
  "the",
  "to",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "with",
]);

function tokenize(value: string): string[] {
  return (value.toLocaleLowerCase("en").match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

function keywordOverlap(
  queryTokens: Set<string>,
  candidate: DocumentModel.RelevantDocumentChunk,
): number {
  if (queryTokens.size === 0) {
    return 0;
  }
  const candidateText = [
    candidate.documentTitle,
    candidate.sectionTitle,
    ...candidate.headingPath,
    candidate.content,
  ].join(" ");
  const candidateTokens = new Set(tokenize(candidateText));
  let matches = 0;
  for (const token of queryTokens) {
    if (candidateTokens.has(token)) {
      matches += 1;
    }
  }
  return matches / queryTokens.size;
}

export function rerankCandidates(
  candidates: DocumentModel.RelevantDocumentChunk[],
  query: string,
  minSimilarity: number,
): RerankedDocumentChunk[] {
  const queryTokens = new Set(tokenize(query));
  return candidates
    .filter((candidate) => candidate.similarity >= minSimilarity)
    .map((candidate) => {
      const overlap = keywordOverlap(queryTokens, candidate);
      return {
        ...candidate,
        rerankScore:
          candidate.similarity * VECTOR_SCORE_WEIGHT +
          overlap * KEYWORD_SCORE_WEIGHT,
      };
    })
    .sort(
      (left, right) =>
        right.rerankScore - left.rerankScore ||
        right.similarity - left.similarity,
    );
}

export async function searchAuthorized(
  query: string,
  authContext: CurrentUserIdentity,
  options: SearchAuthorizedOptions = {},
): Promise<RerankedDocumentChunk[]> {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) {
    throw new RangeError("Search query must not be empty");
  }
  const candidateLimit = options.candidateLimit ?? DEFAULT_CANDIDATE_LIMIT;
  if (
    !Number.isInteger(candidateLimit) ||
    candidateLimit < 1 ||
    candidateLimit > MAX_CANDIDATE_LIMIT
  ) {
    throw new RangeError(
      `Candidate limit must be an integer between 1 and ${MAX_CANDIDATE_LIMIT}`,
    );
  }
  const minSimilarity = options.minSimilarity ?? DEFAULT_MIN_SIMILARITY;
  if (
    !Number.isFinite(minSimilarity) ||
    minSimilarity < 0 ||
    minSimilarity > 1
  ) {
    throw new RangeError("Minimum similarity must be between 0 and 1");
  }
  const category = options.category?.trim();
  if (category !== undefined && !category) {
    throw new RangeError("Category filter must not be empty");
  }

  const provider = createEmbeddingProvider();
  const [embedding] = await generateEmbeddings(provider, [normalizedQuery]);
  const candidates = await DocumentModel.searchDocumentChunks(
    embedding,
    provider.model,
    authContext.teamId,
    {
      category,
      limit: candidateLimit,
    },
  );
  const rankedCandidates = rerankCandidates(
    candidates,
    normalizedQuery,
    minSimilarity,
  );

  console.error("Authorized retrieval candidates reranked", {
    teamId: authContext.teamId,
    candidateCount: candidates.length,
    orderedCandidates: rankedCandidates.map((candidate) => ({
      chunkId: candidate.chunkId,
      similarity: candidate.similarity,
      rerankScore: candidate.rerankScore,
    })),
  });
  return rankedCandidates;
}
