import ollama from "ollama";

export const OLLAMA_EMBEDDING_MODEL = "nomic-embed-text";
export const OLLAMA_CHAT_COMPLETIONS_URL =
  "http://127.0.0.1:11434/v1/chat/completions";
export const OLLAMA_CHAT_MODEL = "llama3:latest";

export async function getEmbedding(text: string): Promise<number[]> {
  const result = await ollama.embeddings({
    model: OLLAMA_EMBEDDING_MODEL,
    prompt: text,
  });
  return result.embedding;
}
