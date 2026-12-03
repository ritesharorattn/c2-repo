import { Ollama } from "ollama";

export const OLLAMA_EMBEDDING_MODEL = "nomic-embed-text";
export const OLLAMA_HOST = (
  process.env.OLLAMA_HOST?.trim() || "http://127.0.0.1:11434"
).replace(/\/+$/u, "");
export const OLLAMA_CHAT_COMPLETIONS_URL = `${OLLAMA_HOST}/v1/chat/completions`;
export const OLLAMA_CHAT_MODEL = "llama3:latest";

const ollama = new Ollama({ host: OLLAMA_HOST });

export async function getEmbedding(text: string): Promise<number[]> {
  const result = await ollama.embeddings({
    model: OLLAMA_EMBEDDING_MODEL,
    prompt: text,
  });
  return result.embedding;
}
