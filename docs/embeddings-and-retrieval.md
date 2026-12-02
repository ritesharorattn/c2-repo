# Embeddings and retrieval

## Embedding provider

The API uses the `openai-compatible` embeddings protocol through a configurable
server-side endpoint. Configure `EMBEDDING_API_URL` to the approved embeddings
endpoint (including its `/embeddings` path), `EMBEDDING_MODEL` to a model
available there, and optionally `EMBEDDING_API_KEY`. The key is read from the
environment and sent only as a bearer token; it is never logged. Requests are
batched and have a 30-second timeout.

The schema and provider contract currently require 1,536-dimensional vectors.
`EMBEDDING_DIMENSIONS` must remain `1536` unless a future migration changes
the pgvector column and index. No endpoint or credential is hard-coded. Since
embedding requests contain document text and retrieval queries, configure only
an organization-approved private/trusted provider; do not route restricted
content to an unapproved third party.

Ingestion generates embeddings before persisting chunks. A provider failure
marks the version failed, records no searchable chunks, retains the original
file, and allows the failed-version retry workflow to run again after provider
configuration is corrected.

## Retrieval

`POST /v1/retrieval` accepts an authenticated JSON body:

```json
{ "question": "How many weeks of annual leave do employees receive?" }
```

The caller's teams are taken only from the authenticated server-side identity.
Both vector and PostgreSQL full-text queries constrain results in SQL to those
teams, the document's active version, an active document, and a completed
processing status before returning chunk text. Candidate lists are deduplicated
by chunk ID, then reranked using vector similarity and query-term overlap.
Results below `RETRIEVAL_MIN_SCORE` are omitted.

Configure `RETRIEVAL_CANDIDATE_LIMIT` (default `30`),
`RETRIEVAL_RESULT_LIMIT` (default `10`), and `RETRIEVAL_MIN_SCORE` (default
`0.55`, range `0` to `1`). PostgreSQL full-text retrieval uses the English
configuration. The vector and full-text indexes are created by migration
`0005_embeddings_retrieval.sql`.

Each result includes chunk content plus the document ID/title/version,
category, filename, effective date, owner team, section ID/heading, page
range, relevance score, and retrieval methods. Restricted or inactive-version
chunks are not returned. This endpoint supplies retrieval evidence only; it
does not call an LLM.

Chunks created before embeddings were enabled have a null vector and can still
appear through full-text retrieval. Newly ingested chunks require embeddings
before their version can become completed and searchable.
