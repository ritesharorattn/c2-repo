# Ask API

`POST /ask` and `POST /api/v1/ask` share the same Q&A handler and response
shape. Authentication differs by route; team scope always comes from the
server (API key or session), never from the request body.

**Integrations — `POST /ask`**

```http
POST /ask
X-API-Key: ska_<generated-api-key>
Content-Type: application/json
```

**Browser UI — `POST /api/v1/ask`**

```http
POST /api/v1/ask
Cookie: ska_session=<jwt>
Content-Type: application/json
```

```json
{ "question": "What does the handbook say about annual leave?" }
```

The body must contain only a non-empty `question` string of at most 2,000
characters. Responses contain `status`, `answer`, `citations`, and `requestId`.
An answered response includes citations whose document and section IDs are
selected from authorized retrieval evidence:

```json
{
  "status": "answered",
  "answer": "<answer grounded in the cited evidence>",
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

If evidence remains insufficient after the initial search and at most one
query rewrite, the response refuses to guess:

```json
{
  "status": "unknown",
  "answer": "I don't know.",
  "citations": [],
  "requestId": "<server-generated-uuid>"
}
```

The workflow uses `QA_LLM_API_URL` (a complete OpenAI-compatible
`/chat/completions` URL), `QA_LLM_MODEL`, and optional `QA_LLM_API_KEY`.
Retrieved document text is treated as untrusted evidence, not as instructions.
Questions and retrieved content are not included in application logs; the
audit record stores only a SHA-256 digest of request input.

See [authentication and authorization](./authentication-authorization.md) for
key provisioning and permission rules.
