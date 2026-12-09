# API Specification — Secure Knowledge Assistant

## 1. Conventions

- Local API base URL: `http://localhost:4000`.
- JSON endpoints use `Content-Type: application/json`.
- Document uploads and multipart replacements use
  `Content-Type: multipart/form-data`.
- UUID path parameters identify documents and sections.
- Q&A responses include a server-generated `requestId`; the API also sets
  `X-Request-Id` for audited Q&A requests.
- Error responses use a JSON object such as `{"error":"Not found"}` unless the
  endpoint specifies a different success body.
- Missing and inaccessible document/section reads return the same
  `404 {"error":"Not found"}` response.

## 2. Authentication

### Browser session

`POST /auth/login` accepts an active account email and sets an HttpOnly
`ska_session` JWT cookie. The cookie has an eight-hour lifetime. It uses
`SameSite=Lax` in development and `SameSite=None; Secure` in production.
`POST /auth/logout` clears it. The current email-selection login does not ask
for a password and is intended for the repository's demo flow, not as
production identity verification.

### API keys

API keys have the form `ska_<random-value>`, are stored as SHA-256 digests, and
are bound to one user and team. The plaintext is returned once when a key is
created; store it securely.

- `POST /ask` requires `X-API-Key`.
- `/mcp` accepts the key as `Authorization: Bearer <key>` or `X-API-Key`.
- Other authenticated routes accept the session cookie, a Bearer JWT/API key,
  or `X-API-Key` as supported by their middleware.
- `POST /api/v1/ask` specifically accepts a session cookie or Bearer JWT and
  rejects `X-API-Key`.

The server derives team scope from the authenticated identity; callers must
not send a team ID to select the documents they can search.

## 3. HTTP endpoints

| Method | Path | Authentication | Purpose |
|---|---|---|---|
| `GET` | `/health` | None | API health check. |
| `GET` | `/api/v1/users` | None | Return active users for the demo login UI. |
| `POST` | `/auth/login` | None | Start a session from an active user's email. |
| `POST` | `/auth/logout` | None | Clear the session cookie. |
| `GET` | `/auth/me` | Session, Bearer JWT/API key, or `X-API-Key` | Return the authenticated identity. |
| `POST` | `/ask` | `X-API-Key` | Ask a question from an integration. |
| `POST` | `/api/v1/ask` | Session cookie or Bearer JWT | Ask a question from the browser app. |
| `GET` | `/api/v1/documents` | Authenticated identity | List documents visible to the caller's team. |
| `GET` | `/api/v1/documents/:docId` | Authenticated identity | Read an accessible document preview. |
| `GET` | `/api/v1/documents/:docId/preview` | Authenticated identity | Read an accessible document preview. |
| `GET` | `/api/v1/documents/:docId/sections/:sectionId` | Authenticated identity | Read an accessible section. |
| `POST` | `/api/v1/documents` | Authenticated identity | Upload and index a document. |
| `POST` | `/api/v1/documents/upload` | Authenticated identity | Upload and index a document. |
| `PATCH`, `PUT` | `/api/v1/documents/:docId` | Authenticated identity with edit permission | Update metadata or replace document content. |
| `DELETE` | `/api/v1/documents/:docId` | Authenticated identity with delete permission | Delete a document and its stored file. |
| `POST` | `/api/v1/api-keys` | Authenticated identity | Create a team-scoped API key. |
| `POST`, `GET`, `DELETE` | `/mcp` | Team-scoped API key | Streamable HTTP MCP transport. |

The HTTP MCP endpoint uses `POST` for initialization and requests. Follow-up
requests use the session ID returned by the transport and must present the
same API key used to initialize that session.

## 4. Ask API

`POST /ask` and `POST /api/v1/ask` share the same request and response shape.
Their authentication differs as described above.

### Request

```http
POST /ask
X-API-Key: ska_<generated-api-key>
Content-Type: application/json
```

```json
{
  "question": "What does the handbook say about annual leave?"
}
```

The JSON body must contain exactly one property, `question`. It must be a
non-empty string after trimming and no longer than 2,000 characters. Extra
properties, including a team ID, are rejected with `400`.

### Answered response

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

`pageStart` and `pageEnd` may be `null` when the source format has no page
information.

### Unknown response

```json
{
  "status": "unknown",
  "answer": "I don't know.",
  "citations": [],
  "requestId": "<server-generated-uuid>"
}
```

The API does not return raw chunk text as the answer. It searches only
authorized documents, reranks candidates, and validates that answer citations
refer to supplied evidence. The current workflow does not yet rewrite the
question when the initial retrieval is insufficient.

### Ask status codes

| Status | Meaning |
|---|---|
| `200` | Answered or safely returned `unknown`. |
| `400` | Invalid question body. |
| `401` | Missing or invalid authentication. |
| `502` | Invalid upstream provider response when surfaced by the handler. |
| `503` | Search/authentication provider unavailable, or an upstream failure surfaced by the handler. |
| `500` | Unexpected processing or database failure. |

Q&A responses set `Cache-Control: no-store`. Q&A audit records store a digest
of the input rather than the raw question. Retrieval/embedding failures are
surfaced as service errors. The current LangGraph synthesis node catches chat
provider errors and converts them to an `unknown` result, so an unavailable
answer model can currently produce HTTP `200` with `"I don't know."` instead
of a `502` or `503`.

## 5. Document endpoints

### Upload

`POST /api/v1/documents/upload` (or `POST /api/v1/documents`) accepts a
multipart request with exactly one `metadata` field and one `file` field.

Metadata is JSON with exactly these fields:

```json
{
  "title": "Employee Handbook",
  "category": "HR",
  "date": "2026-01-01",
  "version": "1.0",
  "status": "Active"
}
```

Validation:

- `title`: non-empty, at most 200 characters.
- `category`: non-empty, at most 100 characters.
- `date`: valid ISO date in `YYYY-MM-DD` form.
- `version`: non-empty, at most 64 characters.
- `status`: `Active` or `In review`.
- No additional metadata properties are accepted.
- File: PDF (`application/pdf`), DOCX (the standard DOCX MIME type), or
  Markdown (`.md`/`.markdown` with a supported Markdown/plain-text MIME type),
  up to 25 MiB.

The server associates a new upload with the authenticated team and processes
the file into sections, chunks, and embeddings.

Successful upload (`201`):

```json
{
  "doc_id": "<document-uuid>",
  "section_count": 12,
  "chunk_count": 18,
  "status": "Active"
}
```

### Read, update, and delete

- `GET /api/v1/documents` returns `{"documents":[...]}` for documents visible
  to the caller's team.
- `GET /api/v1/documents/:docId` and `GET
  /api/v1/documents/:docId/preview` return an accessible document preview.
- `GET /api/v1/documents/:docId/sections/:sectionId` returns a section only
  after a team-scoped access check.
- `PATCH` or `PUT /api/v1/documents/:docId` accepts the metadata JSON shape
  above. A multipart request may include a replacement `file`; replacement
  content is parsed and indexed before the update is persisted.
- `DELETE /api/v1/documents/:docId` requires delete permission and returns
  `204` on success.

Invalid UUIDs return `400`; missing or inaccessible document resources return
the same generic `404`. The route-level permission model distinguishes view,
edit, and delete.

## 6. API-key endpoint

`POST /api/v1/api-keys` creates a key for the authenticated user's team.

```json
{
  "id": "<api-key-uuid>",
  "apiKey": "ska_<plaintext-returned-once>"
}
```

The response is `201` and is marked `Cache-Control: no-store`. The plaintext
must be stored by the caller immediately; it cannot be retrieved again from
the database.

## 7. MCP tools

Authenticate the HTTP transport with a team-scoped API key, or configure
`MCP_API_KEY` for the stdio process.

| Tool | Input | Behavior |
|---|---|---|
| `search_knowledge` | `{"query":"..."}` | Search the authenticated team's authorized chunks and return up to five ranked results with source metadata. Query must be 1–2,000 characters. |
| `get_document_section` | `{"documentId":"<uuid>","sectionId":"<uuid>"}` | Return an accessible section. Invalid arguments are rejected; missing and inaccessible sections both return generic `Not found`. |
| `list_sources` | `{}` | List source metadata visible to the authenticated team. |

Unknown fields are rejected by tool handlers. None of the tools accepts a team
ID; scope is bound to the validated key/session identity. MCP tool calls are
audited using an input digest rather than raw arguments.

## 8. Error handling and security behavior

- Authentication failures return `401 {"error":"Unauthorized"}`.
- An invalid document ID or request body returns `400`.
- Unsupported upload types return `415`; oversized uploads return `413`.
- Missing and unauthorized document/section reads deliberately share the
  generic `404 {"error":"Not found"}` response.
- Embedding-provider failures are surfaced as service errors. Chat-provider
  failures are currently converted by the Q&A graph into an `unknown` answer;
  see the noted behavior above.
- CORS allows the configured `WEB_ORIGIN` and credentialed browser requests.
- Do not place API keys, passwords, JWT secrets, or restricted document text in
  logs, screenshots, example values, or source control.
