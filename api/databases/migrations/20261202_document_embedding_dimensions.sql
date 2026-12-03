DROP INDEX IF EXISTS idx_chunks_embedding;

ALTER TABLE document_chunks
    ALTER COLUMN embedding TYPE VECTOR
    USING embedding::VECTOR;

CREATE INDEX IF NOT EXISTS idx_chunks_embedding
    ON document_chunks
    USING hnsw (embedding vector_cosine_ops);
