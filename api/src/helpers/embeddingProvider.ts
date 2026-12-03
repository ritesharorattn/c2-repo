import {
  getEmbedding,
  OLLAMA_EMBEDDING_MODEL,
} from "./ollama";

const POSTGRES_VECTOR_DIMENSIONS = 1_536;

export interface EmbeddingProvider {
  readonly model: string;
  embed(texts: string[]): Promise<number[][]>;
}

export class EmbeddingProviderError extends Error {
  constructor(
    readonly kind: "configuration" | "request" | "response",
    message: string,
  ) {
    super(message);
    this.name = "EmbeddingProviderError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

class OpenAICompatibleEmbeddingProvider implements EmbeddingProvider {
  readonly model: string;

  constructor(
    private readonly endpoint: URL,
    model: string,
    private readonly apiKey?: string,
  ) {
    this.model = model;
  }

  async embed(texts: string[]): Promise<number[][]> {
    let response: Response;
    try {
      response = await fetch(this.endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify({ model: this.model, input: texts }),
        signal: AbortSignal.timeout(60_000),
        redirect: "error",
      });
    } catch (error) {
      throw new EmbeddingProviderError(
        "request",
        `Embedding provider request failed: ${error instanceof Error ? error.name : "UnknownError"}`,
      );
    }

    if (!response.ok) {
      throw new EmbeddingProviderError(
        "request",
        `Embedding provider returned HTTP ${response.status}`,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new EmbeddingProviderError(
        "response",
        "Embedding provider returned invalid JSON",
      );
    }

    if (!isRecord(payload) || !Array.isArray(payload.data)) {
      throw new EmbeddingProviderError(
        "response",
        "Embedding provider response does not contain embedding data",
      );
    }

    const indexedEmbeddings = payload.data.map((entry, index) => {
      if (!isRecord(entry) || !Array.isArray(entry.embedding)) {
        throw new EmbeddingProviderError(
          "response",
          "Embedding provider returned an invalid embedding",
        );
      }
      const actualIndex = typeof entry.index === "number" ? entry.index : index;
      const embedding = entry.embedding;
      if (
        embedding.length === 0 ||
        embedding.length > POSTGRES_VECTOR_DIMENSIONS ||
        embedding.some(
          (component) =>
            typeof component !== "number" || !Number.isFinite(component),
        )
      ) {
        throw new EmbeddingProviderError(
          "response",
          "Embedding provider returned invalid vector values",
        );
      }
      return {
        index: actualIndex,
        embedding: embedding.map((component) => Number(component)),
      };
    });

    if (
      indexedEmbeddings.length !== texts.length ||
      indexedEmbeddings.some(
        (entry, index) => entry.index !== index,
      )
    ) {
      throw new EmbeddingProviderError(
        "response",
        "Embedding provider returned an unexpected number or order of vectors",
      );
    }

    const dimensions = indexedEmbeddings[0]?.embedding.length;
    if (
      dimensions === undefined ||
      indexedEmbeddings.some(
        (entry) => entry.embedding.length !== dimensions,
      )
    ) {
      throw new EmbeddingProviderError(
        "response",
        "Embedding provider returned vectors with inconsistent dimensions",
      );
    }

    return indexedEmbeddings.map((entry) => entry.embedding);
  }
}

class OllamaEmbeddingProvider implements EmbeddingProvider {
  readonly model = OLLAMA_EMBEDDING_MODEL;

  async embed(texts: string[]): Promise<number[][]> {
    const embeddings: number[][] = [];
    for (const text of texts) {
      let embedding: number[];
      try {
        embedding = await getEmbedding(text);
      } catch (error) {
        throw new EmbeddingProviderError(
          "request",
          `Ollama embedding request failed: ${error instanceof Error ? error.name : "UnknownError"}`,
        );
      }
      if (
        embedding.length === 0 ||
        embedding.length > POSTGRES_VECTOR_DIMENSIONS ||
        embedding.some((component) => !Number.isFinite(component))
      ) {
        throw new EmbeddingProviderError(
          "response",
          "Ollama returned invalid embedding values",
        );
      }
      embeddings.push(embedding);
    }
    return embeddings;
  }
}

export function createEmbeddingProvider(
  environment: NodeJS.ProcessEnv = process.env,
): EmbeddingProvider {
  const endpointValue = environment.EMBEDDING_API_URL?.trim();
  const model = environment.EMBEDDING_MODEL?.trim();
  if (!endpointValue && !model) {
    return new OllamaEmbeddingProvider();
  }
  if (!endpointValue || !model) {
    throw new EmbeddingProviderError(
      "configuration",
      "EMBEDDING_API_URL and EMBEDDING_MODEL must both be configured",
    );
  }

  let endpoint: URL;
  try {
    endpoint = new URL(endpointValue);
  } catch {
    throw new EmbeddingProviderError(
      "configuration",
      "EMBEDDING_API_URL must be an absolute URL",
    );
  }
  const isLocalHttp =
    endpoint.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  if (endpoint.protocol !== "https:" && !isLocalHttp) {
    throw new EmbeddingProviderError(
      "configuration",
      "Embedding provider URLs must use HTTPS except for localhost",
    );
  }

  return new OpenAICompatibleEmbeddingProvider(
    endpoint,
    model,
    environment.EMBEDDING_API_KEY,
  );
}

export async function generateEmbeddings(
  provider: EmbeddingProvider,
  texts: string[],
): Promise<number[][]> {
  const embeddings: number[][] = [];
  for (let start = 0; start < texts.length; start += 64) {
    const batch = texts.slice(start, start + 64);
    const batchEmbeddings = await provider.embed(batch);
    embeddings.push(...batchEmbeddings);
  }
  const dimensions = embeddings[0]?.length;
  if (
    dimensions === undefined ||
    dimensions > POSTGRES_VECTOR_DIMENSIONS ||
    embeddings.some((embedding) => embedding.length !== dimensions)
  ) {
    throw new EmbeddingProviderError(
      "response",
      dimensions !== undefined && dimensions > POSTGRES_VECTOR_DIMENSIONS
        ? `Embedding vectors cannot exceed ${POSTGRES_VECTOR_DIMENSIONS} dimensions`
        : "Embedding provider returned vectors with inconsistent dimensions",
    );
  }
  return embeddings.map((embedding) =>
    embedding.length === POSTGRES_VECTOR_DIMENSIONS
      ? embedding
      : [
          ...embedding,
          ...Array.from(
            { length: POSTGRES_VECTOR_DIMENSIONS - embedding.length },
            () => 0,
          ),
        ],
  );
}
