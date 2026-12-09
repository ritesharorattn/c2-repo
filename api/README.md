# API — users, documents, and API keys

## Local Docker stack

From the repository root, copy `.env.example` to `.env` and run:

```sh
docker compose up --build
```

The stack exposes the web app at `http://localhost:3000` and the API at
`http://localhost:4000`. Compose starts pgvector PostgreSQL and the app but
does not initialize or migrate the database automatically. Run
`docker compose --profile manual run --build --rm db-init` when you want to
apply the base schema, migrations, sample data, and demo users. PostgreSQL data and
uploaded documents are stored in named volumes and remain after
`docker compose down`.

The Compose defaults are for local development only. Replace the sample
database password and JWT secret before using the stack beyond a trusted local
environment. `NEXT_PUBLIC_API_URL` is the browser-facing API address, while
`API_INTERNAL_URL` is used for server-side web requests within Compose.

By default, the API connects to Ollama on the host through
`http://host.docker.internal:11434` for embeddings and chat. On Linux, Compose
maps that name to the host gateway; Ollama must listen on an address reachable
from the containers. Set `OLLAMA_HOST` and `QA_LLM_API_URL` to another
reachable endpoint if needed. Install `nomic-embed-text` and `llama3:latest`
in Ollama, or configure `EMBEDDING_*` and `QA_LLM_*` to use other compatible
providers.

## Endpoints

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/v1/users` | — | Active users for login UI |
| POST | `/auth/login` | — | Email login → HttpOnly JWT cookie + user |
| GET | `/auth/me` | JWT cookie, Bearer, or `X-API-Key` | Current identity |
| POST | `/auth/logout` | — | Clear browser JWT cookie |
| GET | `/api/v1/documents` | JWT cookie, Bearer, or `X-API-Key` | List documents visible to the authenticated team |
| POST | `/api/v1/documents/upload` | JWT cookie, Bearer, or `X-API-Key` | Upload and index a document |
| GET | `/api/v1/documents/:docId/preview` | JWT cookie, Bearer, or `X-API-Key` | Read an accessible document preview |
| GET | `/api/v1/documents/:docId/sections/:sectionId` | JWT cookie, Bearer, or `X-API-Key` | Read an accessible section |
| PATCH | `/api/v1/documents/:docId` | JWT cookie, Bearer, or `X-API-Key` | Update document metadata or replace its content |
| DELETE | `/api/v1/documents/:docId` | JWT cookie, Bearer, or `X-API-Key` | Delete a document |
| POST | `/ask` | `X-API-Key` | Grounded Q&A for integrations |
| POST | `/api/v1/ask` | JWT cookie (or Bearer JWT) | Same Q&A handler for the browser UI |
| POST | `/api/v1/api-keys` | JWT cookie, Bearer, or `X-API-Key` | Create and return new API key |
| POST, GET, DELETE | `/mcp` | Bearer team-scoped API key | Streamable HTTP MCP endpoint |

Document uploads use `multipart/form-data` with a JSON `metadata` field
(`title`, `category`, `date`, `version`, and `status`) and one `file` field.
PDF, DOCX, and Markdown files up to 25 MiB are supported. Metadata-only
updates use JSON; a multipart update may include a replacement file.
Document access is scoped to the authenticated team and its
`document_permissions`.

`POST /ask` requires `X-API-Key`. `POST /api/v1/ask` uses the `ska_session`
cookie (or Bearer JWT) from login. Both routes call the same handler. The body
must contain only a non-empty
`question` string of at most 2,000 characters. The LangGraph workflow
normalizes the question, searches authorized chunks, optionally rewrites once
if no evidence is found, and returns a grounded answer or an explicit unknown
response. It never returns raw chunk content as the primary answer.

```http
POST /ask
X-API-Key: ska_<generated-api-key>
Content-Type: application/json
```

```json
{ "question": "What does the handbook say about annual leave?" }
```

Answered response:

```json
{
  "status": "answered",
  "answer": "The retrieved policy states the answer here.",
  "citations": [
    {
      "documentId": "<document-uuid>",
      "sectionId": "<section-uuid>",
      "documentTitle": "<document title>",
      "sectionTitle": "<section title>",
      "headingPath": ["<heading>"],
      "version": "1.0",
      "date": "2026-01-01",
      "pageStart": 2,
      "pageEnd": 2
    }
  ],
  "requestId": "<server-generated-uuid>"
}
```

If authorized evidence is insufficient, the response is
`{"status":"unknown","answer":"I don't know.","citations":[],"requestId":"..."}`.
Retrieval fetches up to 10 authorized vector candidates and reranks them using
vector similarity and question-token overlap.

When `QA_LLM_API_URL` and `QA_LLM_MODEL` are both unset, the workflow uses
`OLLAMA_HOST` (default `http://127.0.0.1:11434`) with `llama3:latest`.
Override with an OpenAI-compatible chat-completions URL and model name;
`QA_LLM_API_KEY` is optional. HTTPS is required except for localhost and the
Compose-only `host.docker.internal` address. Embeddings default to local Ollama
when `EMBEDDING_API_URL` and `EMBEDDING_MODEL` are unset.

## MCP server

The API exposes `http://localhost:4000/mcp` as a Streamable HTTP MCP endpoint
when the Docker stack is running. Generate a team-scoped API key with
`docker compose exec api yarn db:create-api-key` and configure your MCP client
to send it as a Bearer token or `X-API-Key`. The endpoint validates the key against the
database and binds each MCP session to it. It exposes `search_knowledge`,
`get_document_section`, and `list_sources`; team scope comes from the key and
is never accepted as a tool argument. Do not expose this endpoint outside a
trusted network without HTTPS.

For local stdio clients, configure `MCP_API_KEY` in the environment and start
the server from the repository root:

```sh
yarn mcp:dev
```

Apply the audit logging migration with `npm run db:migrate` before using the
ask endpoint or MCP tools. Calls record generated request IDs, authenticated
client/team IDs, route or tool name, outcome, and duration. Query inputs are
stored as SHA-256 digests; raw questions, document chunks, and API keys are
never written to audit logs.

Login body: `{ "email": "john@company.com" }`. The API sets an `HttpOnly`
`ska_session` cookie; the JWT is not returned to browser JavaScript. Browser
requests call the API directly with `credentials: "include"`. The API allows
credentialed CORS only from `WEB_ORIGIN`. Development uses `SameSite=Lax`;
production uses `SameSite=None; Secure` for cross-origin deployments.

API key response: `{ "id": "…", "apiKey": "ska_…" }` (plaintext once).
The UI's user menu can request a key from `POST /api/v1/api-keys`; it is shown
once and is not persisted by the browser.

## Headers

- Browser UI: HttpOnly `ska_session` cookie, sent automatically to the API
- Direct API clients: `Authorization: Bearer ska_…` or `X-API-Key: ska_…`
- MCP stdio server: `MCP_API_KEY=ska_…` (same generated API key)

## Environment

- `JWT_SECRET` (production, min 16 chars)
- `JWT_EXPIRES_IN` (default `8h`)
- `WEB_ORIGIN` (allowed browser origin; default `http://localhost:3000`)
- `NEXT_PUBLIC_API_URL` (backend URL used by the browser UI; default `http://localhost:4000`)
- `DOCUMENT_STORAGE_DIR` (private document file storage; default `.data/document-storage`)
- `EMBEDDING_API_URL`, `EMBEDDING_MODEL`, `EMBEDDING_API_KEY` (optional OpenAI-compatible embedding provider)
- `QA_LLM_API_URL`, `QA_LLM_MODEL`, `QA_LLM_API_KEY` (OpenAI-compatible chat completion; API key optional)
- PostgreSQL: `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`

Stored document embeddings use 1536 dimensions to remain compatible with
existing databases. Provider vectors below 1536 dimensions are zero-padded;
vectors over 1536 dimensions are rejected. The default local Ollama model is
`nomic-embed-text`. Existing databases should run `npm run db:migrate` to
apply pending schema migrations.

## Database

Fresh database:

```sh
psql -h localhost -U "$PGUSER" -d "$PGDATABASE" -f api/databases/dbSchema.sql
npm run db:migrate
npm run migrate
```

`npm run db:migrate` applies schema migrations; `npm run migrate` loads
`api/databases/data.sql` in one transaction. Run the data import once against
an empty database after applying the schema. Successful imports are recorded,
so rerunning the command skips the snapshot; failed imports are rolled back.

For an existing database, run pending schema migrations with:

```sh
npm run db:migrate
```

Then run `npm run migrate` to load the snapshot if it has not already been
applied.

## Seed

```sh
yarn db:seed-demo-users
```
