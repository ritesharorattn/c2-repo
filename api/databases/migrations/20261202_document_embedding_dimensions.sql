DROP INDEX IF EXISTS idx_chunks_embedding;

-- Older base schema used untyped VECTOR, which breaks casts and HNSW on pgvector.
ALTER TABLE document_chunks DROP COLUMN IF EXISTS embedding;
ALTER TABLE document_chunks ADD COLUMN embedding VECTOR(1536);

CREATE INDEX IF NOT EXISTS idx_chunks_embedding
    ON document_chunks
    USING hnsw (embedding vector_cosine_ops);