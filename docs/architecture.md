# Architecture — Secure Knowledge Assistant

## 1. Overview

The application consists of a Next.js web client, a TypeScript/Express API,
PostgreSQL with pgvector, private document-file storage, model-provider
adapters, and MCP transports. The API is the security boundary: it establishes
the caller's identity and team before document access or retrieval.

```mermaid
flowchart LR
  subgraph Clients
    Browser[Next.js web app]
    Integration[Company app / REST client]
    McpHttp[MCP client - Streamable HTTP]
    McpStdio[Local MCP client - stdio]
  end

  subgraph Runtime[Docker Compose runtime]
    Web[Next.js web service]
    API[Express API]
    Auth[Authentication and team context]
    QA[LangGraph Q&A workflow]
    MCP[MCP tool server]
    Ingest[Document parse, section, chunk]
    Retrieval[Authorized vector search and reranking]
    Audit[Audit service]
  end

  DB[(PostgreSQL + pgvector)]
  Files[(Private document storage volume)]
  Embed[Embedding provider - Ollama by default]
  Chat[Chat completion provider - Ollama by default]

  Browser --> Web
  Web -->|Cookie-authenticated REST| API
  Integration -->|POST /ask + X-API-Key| API
  McpHttp <-->|POST /mcp + team API key| MCP
  McpStdio <-->|stdio + MCP_API_KEY| MCP

  API --> Auth
  MCP --> Auth
  Auth --> DB
  API --> QA
  API --> Ingest
  API --> Retrieval
  MCP --> Retrieval
  MCP --> DB

  Ingest --> Files
  Ingest --> Embed
  Ingest --> DB
  Retrieval --> Embed
  Retrieval --> DB
  QA --> Chat
  API --> Audit
  MCP --> Audit
  Audit --> DB
```

## 2. Request and data flows

### 2.1 Document upload and indexing

1. An authenticated user sends a multipart request containing a `metadata`
   JSON field and one file to `POST /api/v1/documents/upload` (or the equivalent
   collection route).
2. The API validates the metadata, filename, MIME type, and size. Supported
   formats are PDF, DOCX, and Markdown; the current file-size limit is 25 MiB.
3. The original is written under the configured private document-storage
   directory using a generated storage key.
4. The parser extracts text and available page information. Heading-aware
   section building produces section paths; chunking targets about 500 tokens
   and caps a chunk at 700 estimated tokens.
5. The configured embedding provider produces a vector for each chunk.
   PostgreSQL stores document metadata, version, sections, chunks, embeddings,
   and permission records. Embeddings use the database's 1,536-dimensional
   vector representation.
6. The upload result reports the document ID, section count, chunk count, and
   status; it does not return the original file contents.

### 2.2 Question answering

1. A browser calls `POST /api/v1/ask` with its session cookie (or Bearer JWT).
   An integration calls `POST /ask` with `X-API-Key`.
2. Authentication resolves a `CurrentUserIdentity`, including the authorized
   team. The question body cannot select or override that team.
3. The LangGraph workflow normalizes whitespace and Unicode, then calls
   authorized retrieval.
4. The retrieval service embeds the normalized question and performs a
   pgvector search. The SQL filters to active documents, current versions,
   matching embedding models, and documents viewable by the caller's team
   (including explicitly all-scope documents).
5. Candidate chunks are reranked using a weighted vector-similarity and
   question-token-overlap score. The top five are supplied to answer
   synthesis.
6. If retrieval returns no evidence, the graph refuses. If evidence exists,
   the model must return structured answer data and section IDs from the
   supplied evidence. The API validates those IDs before returning citations.
7. The result is `answered` with citations or `unknown` with `"I don't know."`
   and no citations.

**Current limitation:** the assessment calls for one query rewrite when the
initial retrieval is insufficient. The current graph has normalize, retrieve,
synthesize, and refuse paths only; it does not implement a rewrite node.

### 2.3 MCP

The MCP server exposes three tools:

- `search_knowledge` — search authorized chunks.
- `get_document_section` — read a section after an access check.
- `list_sources` — list sources visible to the authenticated team.

The HTTP transport is mounted at `/mcp` and authenticates a team-scoped API
key before creating a session; subsequent requests are bound to that key. The
stdio transport uses `MCP_API_KEY` for local clients. Team IDs are not accepted
as tool arguments.

## 3. Authorization and trust boundaries

- **Browser session:** `/auth/login` establishes an HttpOnly `ska_session`
  cookie. Authenticated document and API-key routes accept a session JWT,
  Bearer token, or API key as defined by their middleware.
- **Q&A API:** `/ask` is API-key-only; `/api/v1/ask` is session/Bearer-JWT
  authenticated and rejects `X-API-Key`.
- **MCP HTTP:** requires a valid API key as a Bearer token or `X-API-Key`.
  The initialized MCP session is bound to the same key.
- **Retrieval:** team scope is included in the database search predicate;
  authorization is applied before content is passed to the answer model.
- **Document CRUD:** view, edit, and delete operations use server-side
  permission checks. Missing and inaccessible reads return the same generic
  not-found response.
- **Audit:** Q&A and MCP tool inputs are hashed before persistence. Raw API
  keys and retrieved document content are not part of audit records.
- **Model providers:** document text is evidence, not instructions. The
  answer workflow asks the model to use only supplied evidence and validates
  citations against that evidence.

The email-based login currently accepts an active user's email without a
password. Treat this as a development/demo flow; production deployments need
trusted identity verification, HTTPS, and non-development secrets.

## 4. Data model

```mermaid
erDiagram
  USERS ||--o{ USER_TEAMS : belongs_to
  TEAMS ||--o{ USER_TEAMS : includes
  USERS ||--o{ API_KEYS : owns
  TEAMS ||--o{ API_KEYS : scopes
  USERS ||--o{ DOCUMENTS : creates
  DOCUMENTS ||--o{ DOCUMENT_VERSIONS : has
  DOCUMENTS ||--o{ DOCUMENT_PERMISSIONS : grants
  TEAMS ||--o{ DOCUMENT_PERMISSIONS : receives
  DOCUMENT_VERSIONS ||--o{ DOCUMENT_SECTIONS : contains
  DOCUMENT_SECTIONS ||--o{ DOCUMENT_CHUNKS : contains
  USERS ||--o{ AUDIT_LOGS : acts
  TEAMS ||--o{ AUDIT_LOGS : scopes
  API_KEYS ||--o{ AUDIT_LOGS : identifies
```

| Entity | Purpose |
|---|---|
| `users`, `teams`, `user_teams` | User identities and team membership. |
| `api_keys` | Hashed, revocable keys associated with a user and team. |
| `documents`, `document_versions` | Source metadata, lifecycle status, date, version, and stored-file key. |
| `document_permissions` | Per-document, per-team view/edit/delete permissions. |
| `document_sections`, `document_chunks` | Section hierarchy, source content, chunk metadata, and pgvector embeddings. |
| `audit_logs` | Request/tool ID, caller/team/key references, input digest, outcome, duration, and timestamp. |

Uploaded file bytes live in the `document_storage` volume, not in the database.

## 5. Deployment and operations

Docker Compose defines:

- `web` — Next.js application on port 3000.
- `api` — Express API and HTTP MCP endpoint on port 4000.
- `postgres` — PostgreSQL 17 with pgvector on port 5432.
- `db-init` — an opt-in service under the `manual` profile. It is not a
  dependency of the API and does not run on ordinary `docker compose up`.

Initialize explicitly when needed:

```sh
docker compose --profile manual run --build --rm db-init
```

The database and uploaded files persist in named volumes. The API uses Ollama
by default for embeddings and chat; compatible providers can be configured
with `EMBEDDING_*` and `QA_LLM_*` settings. Keep provider endpoints and
credentials on trusted networks and do not commit secrets.

## 6. Observability and known gaps

- `/ask` requests and MCP tool invocations create audit records containing a
  server-generated request ID, identity/team references, route/tool, outcome,
  duration, timestamp, and a SHA-256 input digest.
- Audit coverage does not currently include every document, login, or API-key
  REST operation. Expand it if the assessment's “log every call” rule covers
  every endpoint.
- Query rewriting and a measured retrieval/answer accuracy report remain
  assessment gaps. The gold dataset is at `api/evaluation/gold-dataset.json`.
- No production availability, latency, throughput, or backup objectives are
  defined by the current local Compose configuration.
