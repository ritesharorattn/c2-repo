# Requirement Analysis — Secure Knowledge Assistant

## 1. Purpose and source

This analysis translates the requirements in `Assessment.pdf` into functional
and non-functional requirements, then compares them with the current repository
implementation. The assessment describes a company knowledge assistant for
policies, handbooks, runbooks, and finance guidelines, including confidential
documents that must be restricted by team.

The implementation status below reflects the code and configuration currently
in this repository. A listed gap is not treated as an implemented feature.

## 2. Problem and objectives

Employees need a single place to find reliable answers in company documents.
The system must reduce manual searching without allowing one team to see
another team's restricted information. Answers must be grounded in retrieved
content, cite their sources, and explicitly decline when that content does not
support an answer.

The assessment's primary objectives are:

1. Ingest documents as sections and searchable chunks with useful metadata.
2. Authenticate requests and apply document permissions on the server.
3. Offer the same knowledge capability through an HTTP API and MCP tools.
4. Return verifiable citations or an explicit unknown response.
5. Record auditable activity without logging credentials or restricted text.
6. Measure retrieval and answer quality and provide an evaluation report.

## 3. Stakeholders

| Stakeholder | Need |
|---|---|
| Employee | Ask questions and receive a supported answer with document/section citations. |
| HR, Finance, and other document owners | Upload and maintain their team's source documents. |
| Application or MCP client | Call the assistant using a credential with a fixed team scope. |
| Operator | Configure the API, database, model providers, document storage, and manual database initialization. |
| Assessor | Verify the specified requirements, Docker workflow, graph, and evaluation evidence. |

## 4. Functional requirements and coverage

| ID | Requirement | Current coverage |
|---|---|---|
| FR-01 | Accept policy documents and metadata, then extract them into sections and chunks. | **Implemented.** Authenticated multipart uploads support PDF, DOCX, and Markdown. Parsing retains available page metadata; sections are chunked before embeddings are generated. |
| FR-02 | Preserve document metadata, versions, team permissions, and source references for retrieval. | **Implemented.** Document records, versions, section/chunk records, permission rows, and citation metadata are persisted in PostgreSQL. Uploaded originals are held in private file storage. |
| FR-03 | Generate embeddings and retrieve/rerank relevant chunks. | **Implemented.** pgvector similarity search is followed by reranking using vector similarity and question-token overlap. The default candidate limit is 10, minimum similarity is 0.45, and the answer workflow uses up to 5 chunks. |
| FR-04 | Prevent access to documents outside the authenticated user's team. | **Implemented for document and retrieval paths.** The server derives team scope from a verified session or API key. Restricted documents require a matching view permission; clients cannot choose the search team. |
| FR-05 | Expose `search_knowledge`, `get_document_section`, and `list_sources` as MCP tools. | **Implemented.** The API provides Streamable HTTP MCP at `/mcp`; a stdio transport is available for local MCP clients. Tool arguments do not define team scope. |
| FR-06 | Provide `POST /ask` authenticated by an API key. | **Implemented.** `/ask` requires `X-API-Key` and uses the key's associated team scope. The browser has a separate session-authenticated `/api/v1/ask` route. |
| FR-07 | Cite the document and section behind every answered response. | **Implemented.** Answer citations are selected from retrieved evidence and include document/section IDs, titles, heading path, version, date, and available page range. Invalid or unsupported citation IDs cause an unknown response. |
| FR-08 | Say “I don't know” when authorized documents do not support an answer. | **Implemented.** The workflow returns status `unknown`, the answer `I don't know.`, and an empty citations array when retrieval or synthesis cannot support an answer. |
| FR-09 | Use a LangGraph workflow to normalize/route the question, check evidence, rewrite once if needed, answer with citations, or refuse. | **Partially implemented.** The graph normalizes the question, retrieves authorized evidence, then synthesizes or refuses. It does **not** currently rewrite the query; the `rewriteCount` remains zero. |
| FR-10 | Record calls with time, team, tool, query, and outcome, while never storing raw API keys or restricted content in the audit record. | **Partially implemented.** `/ask` requests and MCP tool calls write audit records with identity/team, route/tool, timestamp, outcome, duration, request ID, and a SHA-256 digest of input. The digest is not the raw question or tool arguments. Other REST operations are not consistently audited, so “every call” is not yet met if it includes all endpoints. |
| FR-11 | Provide an evaluation report with retrieval and answer accuracy. | **Gap.** A gold-question dataset exists at `api/evaluation/gold-dataset.json`, but a measured evaluation report with retrieval and answer accuracy is not present in the current repository. No scores are asserted here. |
| FR-12 | Package and run the application with Docker Compose. | **Implemented.** Compose defines the web application, API, and pgvector PostgreSQL. Database initialization is an explicit manual-profile operation, not a startup side effect. |
| FR-13 | Provide a repository README and graph diagram. | **Implemented.** The repository contains a README and the diagram `graphDigram.svg`. |
| FR-14 | Provide a 4–5 minute screen recording. | **Not verified in the repository.** Treat this as a separate assessment submission deliverable. |

## 5. Business rules

1. Authorization is enforced by server-side authentication, access-control
   checks, and team-filtered retrieval; prompts are not an authorization
   boundary.
2. A document's team scope comes from the authenticated identity. A question,
   request body, or MCP tool argument cannot override it.
3. An all-scope document may be viewed by any authenticated team. A restricted
   document requires an explicit view permission for the caller's team.
4. An inaccessible or missing document/section read uses a generic
   `404 Not found` response so that a restricted resource's existence is not
   disclosed.
5. Only section IDs present in the authorized evidence may be cited in an
   answer.
6. API keys are returned as plaintext only when created. Persisted keys are
   SHA-256 digests; credentials must not be copied into source control or logs.
7. Audit records store an input digest rather than raw question/tool input.
   Retrieved document text and API keys must not be written into audit records.
8. Database schema initialization, schema migration, and snapshot data import
   are manual operations; ordinary `docker compose up` must not seed or migrate
   the database.

## 6. Non-functional requirements

### Security and privacy

- Enforce least privilege for each request and each document operation.
- Use TLS for non-local model-provider endpoints and protect API keys, JWT
  secrets, database credentials, and uploaded files.
- Keep uploaded originals in private storage and serve content only after
  authorization.
- Return no-store responses for sensitive Q&A and document reads where
  configured by the API.
- Keep logs and audit data free of raw API keys and restricted document text.
- Use the same not-found response for missing and inaccessible document
  resources.

### Reliability and correctness

- Validate question and upload metadata before processing.
- Return citations only from retrieved, authorized evidence.
- Return the safe unknown answer rather than inventing unsupported facts.
- Report provider and database errors with explicit service errors rather than
  returning an invented successful answer.
- Preserve database contents across normal Compose restarts using named
  volumes.

### Performance and capacity

- The current upload limit is 25 MiB per file.
- Document ingestion limits section and chunk counts to 5,000 each.
- Retrieval defaults to 10 vector candidates and reranks them before selecting
  up to 5 for answer synthesis.
- The current implementation is a local/demo-oriented Compose deployment;
  production throughput and availability targets are not specified by the
  assessment or configured in the repository.

## 7. Acceptance criteria

The following checks make the principal requirements testable:

1. **Authentication:** an invalid or missing API key cannot use `/ask`; a
   valid key resolves to its stored team.
2. **Team isolation:** a team cannot retrieve, preview, or cite a restricted
   document for which it has no view permission.
3. **No disclosure:** a missing section and a section in an inaccessible
   document produce the same generic not-found result.
4. **Grounding:** an answered response has at least one citation whose section
   is among the authorized retrieval results.
5. **Unknown handling:** with no supporting authorized evidence, the response
   is `status: "unknown"`, answer `"I don't know."`, and `citations: []`.
6. **MCP scope:** all three tools work for the authenticated team; none accepts
   a caller-selected team ID.
7. **Audit privacy:** Q&A and MCP calls record request metadata and an input
   digest, without persisting the raw API key, question, tool arguments, or
   retrieved content.
8. **Manual initialization:** plain `docker compose up` starts the app and
   database without importing snapshot data; the manual profile performs
   initialization only when explicitly run.
9. **Assessment completion:** add the one-time query rewrite behavior, audit
   coverage for any remaining in-scope calls, measured retrieval/answer
   accuracy, and the screen recording before claiming every assessment item
   complete.

## 8. Assumptions and open items

- Team membership and document permissions are the authoritative access model.
- The seeded data and email-selection login are development conveniences, not
  a substitute for production identity verification. The current login route
  accepts an active account email and does not request a password.
- Ollama is the default local embedding/chat provider; compatible external
  providers can be configured through environment variables.
- The assessment mentions approximately 40 documents, but the application
  does not impose a 40-document limit.
- Confirm with the assessor whether “log every call” means Q&A/MCP activity or
  every REST endpoint; the current audit coverage is limited to Q&A requests
  and MCP tool calls.
