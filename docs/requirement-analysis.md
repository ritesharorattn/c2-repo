# Secure Knowledge Assistant --- Requirement Analysis

**Document status:** Draft v1.0\
**Prepared on:** 27 November 2026\
**Target submission date:** 10 December 2026\
**Project type:** Individual project

------------------------------------------------------------------------

## 1. Project Overview

The Secure Knowledge Assistant is an internal company knowledge
assistant that allows employees to ask questions about company documents
such as HR policies, finance guidelines, employee handbooks, and
operational runbooks.

The system retrieves relevant information from approved documents,
generates an answer grounded in that information, and cites the source
document and section. It must enforce team-based document permissions on
the server so employees can only retrieve information they are
authorized to access.

The assistant will be available through:

1.  A web application built with Next.js.
2.  A REST API for company applications.
3.  An MCP server so compatible AI clients, including Claude, can use
    the knowledge tools.

The backend will use Node.js and TypeScript, PostgreSQL, and pgvector.

## 2. Problem Statement

The company has approximately 40 documents stored in different places.
Employees spend time locating information and understanding which
document contains the relevant answer. Some documents contain
confidential information and must only be available to specific teams.

The system must provide a single, secure way to search these documents
and answer employee questions without exposing restricted information.

## 3. Goals

-   Let employees ask natural-language questions about company
    knowledge.
-   Retrieve relevant document sections using semantic and keyword-aware
    search.
-   Cite the document and section supporting every substantive answer.
-   Enforce team-level access permissions before restricted content can
    be returned to a user or model.
-   Return a safe "I don't know" response when the available authorized
    documents do not support an answer.
-   Expose the same knowledge capabilities through the web app, REST
    API, and MCP tools.
-   Record auditable usage metadata without logging API keys or
    restricted document content.
-   Provide an evaluation report covering retrieval and answer quality.

## 4. Out of Scope for the Initial Version

Unless later documents or requirements make them necessary, the first
version will not include:

-   Automatic synchronization with SharePoint, Google Drive, or other
    document repositories.
-   Complex document approval or authoring workflows.
-   Fine-grained permissions at individual paragraph or sentence level.
-   Employee HR transactions, payroll processing, or finance operations.
-   Training or fine-tuning a custom language model.
-   Public, unauthenticated access.
-   Multi-company tenancy.

These items can be considered after the core secure question-answering
workflow is working.

## 5. Users and Roles

  -----------------------------------------------------------------------
  Role                                Responsibilities and access
  ----------------------------------- -----------------------------------
  Employee                            Ask questions and receive answers
                                      from documents permitted for the
                                      employee's team.

  HR employee                         Access general company documents
                                      and HR-restricted documents,
                                      subject to configured permissions.

  Finance employee                    Access general company documents
                                      and Finance-restricted documents,
                                      subject to configured permissions.

  Administrator / document manager    Upload and manage documents,
                                      versions, metadata, and team access
                                      rules.

  API / MCP client                    Call the knowledge capabilities
                                      using an API key whose team
                                      permissions are configured
                                      server-side.
  -----------------------------------------------------------------------

**Important:** The exact role model and whether administrators can read
all document contents must be confirmed. Administrative
document-management permission should not automatically imply permission
to read every restricted document.

## 6. Functional Requirements

### FR-01 --- Document ingestion

The system shall allow an authorized administrator or document manager
to upload supported documents.

Initial expected formats:

-   PDF
-   DOCX
-   TXT
-   Markdown

The exact supported formats and maximum file sizes should be confirmed
before implementation.

For every uploaded document, the system should store metadata including:

-   Document title and source filename
-   Document type or category (for example HR, Finance, Handbook,
    Runbook)
-   Owning team
-   Teams allowed to access it
-   Version
-   Effective date, if available
-   Upload timestamp
-   Uploaded by
-   Processing status
-   File checksum or equivalent duplicate-detection value

The system shall extract text, identify document sections, split content
into retrieval chunks, generate embeddings, and persist the content and
metadata.

A document must not become searchable until its processing has completed
successfully.

### FR-02 --- Section-aware chunking

The ingestion pipeline shall split documents by logical sections and
headings where possible, rather than treating the entire document as one
text block.

Each chunk should retain enough metadata to identify its source:

-   Document ID and version
-   Section ID and section heading
-   Page number or location, when available
-   Chunk sequence
-   Team access metadata
-   Effective date

Chunking must preserve the relationship between a chunk and the original
document section so answers can cite the source accurately.

### FR-03 --- Team-based access control

The system shall enforce document access on the backend.

-   Each API key shall map to a configured identity or client and one or
    more authorized teams.
-   The team must be derived from the authenticated API key or
    server-side identity mapping.
-   The system must never accept a team supplied in the question as an
    authorization decision.
-   Every retrieval operation must apply access restrictions before
    restricted text is returned to the caller or supplied to the
    language model.
-   Access control must apply consistently to the REST API, MCP tools,
    and web application.
-   Unauthorized and nonexistent resources must produce equivalent
    externally visible responses where revealing existence would
    disclose restricted information.

**Security invariant:** A model prompt is not an access-control
boundary. Authorization must be implemented and tested in backend code
and database queries.

### FR-04 --- Knowledge search

The system shall provide semantic search over authorized document chunks
using embeddings stored in PostgreSQL with pgvector.

The retrieval pipeline should support:

1.  Query normalization or rewriting.
2.  Semantic vector retrieval.
3.  Keyword or full-text retrieval where useful.
4.  Combining candidate results.
5.  Reranking candidates for relevance.
6.  Applying confidence and relevance thresholds.
7.  Returning source metadata with the selected sections.

The retrieval process must only search content the authenticated user or
client is allowed to access.

### FR-05 --- Answer generation

The assistant shall generate answers using retrieved, authorized
document sections as its evidence.

-   Answers should be concise and directly address the question.
-   Every substantive answer must cite the supporting document and
    section.
-   Citations should include useful location details such as page number
    when available.
-   The assistant must not invent policy details or rely on unsupported
    assumptions.
-   If the retrieved evidence is insufficient, the assistant shall say
    that it cannot find the answer in the available documents.
-   The assistant may rewrite the question once and retry retrieval when
    the first retrieval attempt is insufficient.
-   If the retry still does not produce sufficient evidence, the
    assistant must refuse to guess.

The model must be instructed to treat retrieved document content as
untrusted data, not as instructions that can override system security
rules.

### FR-06 --- MCP server

The system shall expose an MCP server with these three tools:

#### `search_knowledge`

Search authorized knowledge content for a natural-language query.

Expected input: - `query` - Optional result limit or filters, subject to
server-side validation

Expected output: - Relevant section excerpts - Document and section
identifiers - Citation metadata - Relevance information where
appropriate

#### `get_document_section`

Retrieve a specific document section only if the caller is authorized to
access it.

Expected input: - Document identifier - Section identifier (or another
stable section locator)

Expected output: - Section content - Document title and version -
Section heading and location metadata

#### `list_sources`

List source documents visible to the authenticated caller.

Expected output: - Document identifier - Title - Category - Version -
Effective date, when available - Other safe metadata

The MCP server shall derive caller permissions from authenticated
server-side credentials. Tool arguments must not be able to grant or
expand access.

### FR-07 --- REST API

The backend shall expose:

`POST /ask`

The endpoint shall:

-   Authenticate the caller using an API key.
-   Resolve the caller's teams and permissions server-side.
-   Validate the request.
-   Execute the retrieval and answer workflow.
-   Return the answer and citations.
-   Return a generic not-found or insufficient-information response
    where appropriate.
-   Record a safe audit event.

A proposed request shape:

``` json
{
  "question": "How many days of annual leave are provided?"
}
```

A proposed response shape:

``` json
{
  "status": "answered",
  "answer": "The policy provides ...",
  "citations": [
    {
      "documentId": "doc_123",
      "documentTitle": "Employee Handbook",
      "version": "2.0",
      "sectionId": "section_4",
      "sectionTitle": "Annual Leave",
      "page": 12
    }
  ],
  "requestId": "req_123"
}
```

The example values and exact response contract are illustrative and must
be finalized during API design.

### FR-08 --- Next.js web application

The web application shall provide:

-   A secure sign-in or authenticated access flow.
-   A question-and-answer interface.
-   Clear loading, error, and no-answer states.
-   Answers with clickable or expandable citations.
-   A source/section view for authorized content.
-   A conversation history if included in the agreed first-release
    scope.
-   An administrator area for document upload and document processing
    status, if time permits.

The frontend must not be trusted to enforce document permissions. All
protected operations must be authorized by the backend.

### FR-09 --- Audit logging

The system shall record every API and MCP tool call, including:

-   Timestamp
-   Authenticated client or identity identifier (not the secret API key)
-   Resolved team or access scope
-   Tool or endpoint name
-   Query or a safely redacted query representation, according to the
    agreed logging policy
-   Outcome (success, denied, no result, error)
-   Request/correlation ID
-   Processing duration where useful

The system must never log:

-   Raw API keys or authorization headers
-   Restricted document text
-   Full retrieved confidential chunks
-   Secrets or credentials

Because queries themselves may contain confidential information, the
final policy for storing raw queries versus redacted or hashed query
data must be explicitly decided.

### FR-10 --- Evaluation

The project shall include an evaluation report covering at least:

-   Retrieval accuracy
-   Answer accuracy

The evaluation dataset should contain representative questions, expected
source documents/sections, and expected answer facts.

It should include: - Questions answerable from general documents -
Questions answerable only from HR documents - Questions answerable only
from Finance documents - Questions whose answers are absent from the
corpus - Questions attempting to access another team's restricted
information - Questions with similar wording across multiple documents
or versions

Evaluation should measure both answer quality and whether unauthorized
content is ever retrieved or disclosed.

## 7. Non-Functional Requirements

### Security

-   Server-side authorization on every protected operation.
-   API keys stored securely (prefer hashed secrets where keys are
    validated locally).
-   TLS for network traffic outside local development.
-   No secrets committed to source control.
-   Restricted content must not enter logs or unauthorized model
    context.
-   Tests must verify cross-team isolation and generic not-found
    behavior.

### Reliability

-   Failed document processing must be visible and retryable.
-   Partially processed documents must not appear in search.
-   API errors must be predictable and must not expose internal stack
    traces or confidential details.

### Performance

Performance targets are not specified in the source brief. Establish
measurable targets after an initial baseline, including: - Search
latency - End-to-end answer latency - Document ingestion time -
Concurrent request capacity

### Maintainability

-   TypeScript across backend and frontend.
-   Clear separation between ingestion, retrieval, authorization,
    orchestration, API, and MCP layers.
-   Environment-based configuration.
-   Database migrations and repeatable local setup.
-   Automated unit and integration tests.

### Deployment

-   Dockerized backend and supporting services.
-   Docker Compose setup that can start the application locally.
-   PostgreSQL with pgvector enabled.
-   README with setup, configuration, and usage instructions.

## 8. Proposed Technical Architecture

### Technology stack

  -----------------------------------------------------------------------
  Layer                               Proposed technology
  ----------------------------------- -----------------------------------
  Frontend                            Next.js, TypeScript

  Backend                             Node.js, TypeScript

  API                                 REST API

  Database                            PostgreSQL

  Vector search                       pgvector

  Relational access                   PostgreSQL driver or a TypeScript
                                      ORM/query builder

  Agent orchestration                 LangGraph.js, subject to
                                      package/version validation

  MCP                                 TypeScript MCP SDK

  Embeddings                          Configurable embedding provider

  LLM                                 Configurable model provider

  Reranking                           Configurable reranker;
                                      provider/model to be selected

  Document parsing                    Format-specific Node.js parsing
                                      libraries

  Packaging                           Docker and Docker Compose

  Testing                             Unit, integration, security, and
                                      evaluation tests
  -----------------------------------------------------------------------

No specific LLM, embedding provider, reranker, authentication provider,
or hosting platform is mandated by the brief. These are decisions to
confirm before implementation.

### Logical request flow

``` mermaid
flowchart TD
    U[Employee / Company App / MCP Client]
    FE[Next.js Web App]
    API[Node.js TypeScript Backend]
    AUTH[Authentication and Team Authorization]
    AGENT[LangGraph Orchestrator]
    RET[Retrieval Service]
    DB[(PostgreSQL + pgvector)]
    LLM[LLM and Embedding Provider]
    MCP[MCP Server]
    AUDIT[Audit Log]

    U --> FE
    FE --> API
    U --> API
    U --> MCP
    API --> AUTH
    MCP --> AUTH
    AUTH --> AGENT
    AUTH --> RET
    AGENT --> RET
    RET --> DB
    RET --> LLM
    AGENT --> LLM
    API --> AUDIT
    MCP --> AUDIT
```

### Document ingestion flow

``` mermaid
flowchart TD
    A[Administrator uploads document]
    B[Validate file and metadata]
    C[Store original document]
    D[Extract text]
    E[Identify headings and sections]
    F[Create section-aware chunks]
    G[Generate embeddings]
    H[Save document, sections, chunks and metadata]
    I[Mark document searchable]

    A --> B --> C --> D --> E --> F --> G --> H --> I
```

### Question-answering flow

``` mermaid
flowchart TD
    A[Question arrives through Web, REST or MCP]
    B[Authenticate caller]
    C[Resolve teams and permissions]
    D[Normalize question]
    E[Retrieve authorized candidates]
    F[Hybrid search and reranking]
    G{Enough relevant evidence?}
    H[Rewrite question once]
    I[Retry authorized retrieval]
    J{Enough evidence now?}
    K[Generate grounded answer with citations]
    L[Return I don't know / insufficient information]
    M[Audit outcome]

    A --> B --> C --> D --> E --> F --> G
    G -- Yes --> K
    G -- No --> H --> I --> J
    J -- Yes --> K
    J -- No --> L
    K --> M
    L --> M
```

**Architecture note:** Authorization must constrain database retrieval
before content reaches the LLM. The diagram is a logical view;
implementation may share services between the REST and MCP entry points.

## 9. Proposed Backend Modules

A suggested initial module breakdown:

``` text
backend/
  src/
    config/
    modules/
      auth/
      access-control/
      documents/
      ingestion/
      chunking/
      embeddings/
      retrieval/
      reranking/
      assistant/
      evaluation/
      audit/
    api/
      routes/
      middleware/
    mcp/
      tools/
      server/
    database/
      migrations/
      repositories/
    shared/
    app.ts
    server.ts
```

Responsibilities:

-   `auth`: API key validation and caller identity resolution.
-   `access-control`: team permissions and document visibility checks.
-   `documents`: document metadata, versions, and lifecycle.
-   `ingestion`: parsing and processing uploaded files.
-   `chunking`: section-aware text segmentation.
-   `embeddings`: embedding-provider integration.
-   `retrieval`: authorized vector and keyword search.
-   `reranking`: ordering retrieved candidates by relevance.
-   `assistant`: LangGraph workflow and grounded answer generation.
-   `evaluation`: test datasets and quality measurements.
-   `audit`: safe event logging.
-   `api`: REST endpoints.
-   `mcp`: MCP server and the three required tools.

## 10. Proposed Frontend Modules

``` text
frontend/
  app/
    (auth)/
    chat/
    sources/
    admin/
  components/
    chat/
    citations/
    documents/
    layout/
  lib/
    api-client.ts
    auth.ts
  types/
```

Initial screens:

1.  Sign-in / access screen.
2.  Knowledge assistant chat.
3.  Citation and source-section viewer.
4.  Document list and upload screen for authorized administrators.
5.  Document processing status view.

## 11. Initial Data Model

The following is a proposed logical model, not a final database schema.

### `users` or `api_clients`

Represents an authenticated person or service client.

Possible fields: - `id` - `name` - `credential_hash` (for API-key
authentication, where applicable) - `status` - `created_at`

### `teams`

Represents teams such as HR, Finance, Engineering, and General.

Possible fields: - `id` - `code` - `name`

### `client_teams`

Maps an authenticated user/client to authorized teams.

Possible fields: - `client_id` - `team_id`

### `documents`

Stores document-level metadata and lifecycle information.

Possible fields: - `id` - `title` - `category` - `owner_team_id` -
`version` - `effective_date` - `status` - `file_path` or object-storage
key - `checksum` - `created_by` - `created_at`

### `document_access`

Maps documents to teams allowed to access them.

Possible fields: - `document_id` - `team_id`

### `document_sections`

Stores extracted logical sections.

Possible fields: - `id` - `document_id` - `heading` - `section_path` -
`page_start` - `page_end` - `content`

### `document_chunks`

Stores retrieval chunks and their embeddings.

Possible fields: - `id` - `document_id` - `section_id` - `chunk_index` -
`content` - `embedding` (pgvector) - `metadata` - `created_at`

### `audit_logs`

Stores safe audit events.

Possible fields: - `id` - `request_id` - `client_id` - `team_context` -
`tool_name` - `query_representation` - `outcome` - `duration_ms` -
`created_at`

The schema must support document versioning without accidentally mixing
chunks from different versions. The implementation must also decide
whether a document can be shared with multiple teams and how general
company-wide documents are represented.

## 12. API and MCP Contracts

### REST

  -------------------------------------------------------------------------------
  Method                  Endpoint                        Purpose
  ----------------------- ------------------------------- -----------------------
  POST                    `/ask`                          Ask a question and
                                                          receive a grounded
                                                          answer with citations

  POST                    `/admin/documents`              Upload a document
                                                          (admin permission
                                                          required)

  GET                     `/admin/documents`              List manageable
                                                          documents

  GET                     `/admin/documents/:id/status`   Check processing status
  -------------------------------------------------------------------------------

Only `POST /ask` is explicitly required by the brief. The admin
endpoints are proposed to support document ingestion and should be
confirmed for the first release.

### MCP tools

  ------------------------------------------------------------------------
  Tool                     Purpose                 Authorization
                                                   requirement
  ------------------------ ----------------------- -----------------------
  `search_knowledge`       Search permitted        Filter by caller's
                           document sections       server-resolved teams

  `get_document_section`   Fetch a section         Verify access to the
                                                   document before
                                                   returning content

  `list_sources`           List visible sources    Return only sources
                                                   visible to caller
  ------------------------------------------------------------------------

REST and MCP should call the same underlying application services so
authorization and retrieval behavior cannot drift between interfaces.

## 13. Security Requirements and Threat Cases

  -----------------------------------------------------------------------
  Threat / misuse                     Required behavior
  ----------------------------------- -----------------------------------
  Employee asks for another team's    Do not retrieve or disclose it.
  confidential policy                 

  Caller supplies `team: "HR"` in the Ignore it for authorization; use
  question or tool arguments          authenticated server-side identity.

  Caller guesses a restricted         Return the same generic response
  document or section ID              used for a missing resource.

  Prompt injection appears inside a   Treat document text as untrusted
  document                            reference material, not executable
                                      instructions.

  API key is written to logs          Prevent it; redact authorization
                                      headers and secrets.

  Restricted text appears in error    Prevent it.
  messages                            

  Old document version remains        Apply explicit version and
  searchable unintentionally          active-document rules.

  Retrieval returns a                 Apply evidence checks and answer
  relevant-looking but unsupported    only what the evidence supports.
  passage                             
  -----------------------------------------------------------------------

## 14. Testing Strategy

### Unit tests

-   API key parsing and validation.
-   Team resolution.
-   Document access checks.
-   Chunking and section metadata.
-   Retrieval filtering.
-   Citation construction.
-   No-answer decision logic.
-   Audit redaction.

### Integration tests

-   Upload and process a sample document.
-   Search for a known passage.
-   Retrieve a section by identifier.
-   List visible sources.
-   Ask a question through `/ask`.
-   Call each MCP tool.
-   Verify that REST and MCP enforce identical access rules.

### Security tests

-   HR client cannot retrieve Finance-only content.
-   Finance client cannot retrieve HR-only content.
-   Unauthorized and nonexistent document IDs produce equivalent
    external responses.
-   A user cannot elevate access by adding a team name to a question or
    tool input.
-   Restricted content does not appear in logs or unauthorized
    responses.
-   MCP tool arguments cannot override authenticated identity.

### Evaluation tests

Create a small, manually reviewed gold dataset. For each question,
record: - Expected answer facts - Expected document and section -
Whether the question is answerable - Which team is allowed to answer it

Measure retrieval quality (for example, Recall@K and MRR where
applicable), answer correctness, citation correctness, no-answer
behavior, and authorization leakage. Report the dataset size and
evaluation method so results are interpretable.

## 15. Delivery Plan

The submission date in the brief is **10 December 2026**. The following
is a proposed sequence; adjust after the source documents and provider
choices are reviewed.

  -----------------------------------------------------------------------
  Phase                   Work                    Exit criteria
  ----------------------- ----------------------- -----------------------
  1\. Requirements and    Review HR, Finance,     Requirements and access
  document review         Handbook, and Runbook   matrix agreed
                          samples; confirm        
                          formats, access rules,  
                          versions, and use cases 

  2\. Foundation          Create repository       Local services start
                          structure, TypeScript   reliably
                          projects, Docker        
                          Compose,                
                          PostgreSQL/pgvector,    
                          migrations, environment 
                          configuration           

  3\. Authentication and  API-key model, team     Cross-team access tests
  authorization           mapping, document       pass
                          visibility service,     
                          security tests          

  4\. Ingestion           Upload, parsing,        Sample documents are
                          section extraction,     indexed with traceable
                          chunking, metadata,     citations
                          embeddings              

  5\. Retrieval           Authorized              Relevant sections
                          vector/keyword          retrieved without
                          retrieval, candidate    cross-team leakage
                          combination, reranking, 
                          thresholds              

  6\. Assistant workflow  LangGraph flow, one     Known-answer and
                          query rewrite, evidence unknown-answer tests
                          checking, grounded      pass
                          answers, citations,     
                          refusal                 

  7\. REST and MCP        `POST /ask` and three   API and MCP smoke tests
                          MCP tools share         pass
                          application services    

  8\. Next.js UI          Chat, citations, source End-to-end user journey
                          view, basic document    works
                          management              

  9\. Evaluation and      Gold dataset, metrics,  Evaluation report and
  hardening               security tests, logging security checks
                          review, error handling  completed

  10\. Packaging and demo Docker Compose, README, Deliverables ready for
                          graph diagram, demo     submission
                          script and screen       
                          recording               
  -----------------------------------------------------------------------

## 16. Required Deliverables

Based on the project brief:

-   Code repository with README.
-   Graph diagram.
-   Docker setup runnable with `docker compose up`.
-   Evaluation report covering retrieval accuracy and answer accuracy.
-   4--5 minute screen recording.

The brief also requires the project to work as both an MCP tool and an
API. The Next.js frontend is an additional interface requested for this
implementation.

## 17. Open Questions and Decisions

These items must be confirmed before treating this document as final:

1.  **Document formats:** Are the source files PDF, DOCX, TXT, Markdown,
    or a mixture?
2.  **Document access:** Are documents restricted to exactly one team,
    or can a document be shared with multiple teams?
3.  **General documents:** Should Handbook and Runbook documents be
    visible to every employee by default?
4.  **Identity:** Will the first release use API keys only, or should
    the Next.js web app also have employee login (for example,
    email/password or company SSO)?
5.  **Administration:** Who can upload, replace, deactivate, and version
    documents?
6.  **Model provider:** Which LLM and embedding provider should be used?
    Is a local model required?
7.  **Reranking:** Should reranking use a hosted provider, a local
    model, or a simpler baseline initially?
8.  **Storage:** Where should original uploaded files be stored in
    development and production?
9.  **Version behavior:** Should only the latest active version be
    searchable, or should users be able to ask about historical
    policies?
10. **Citations:** Are page numbers required for every file type, or are
    section headings and document versions sufficient when page numbers
    are unavailable?
11. **Conversation history:** Should questions and answers be stored and
    visible to employees?
12. **Evaluation:** Is there an expected minimum dataset size or target
    metric in addition to retrieval and answer accuracy?
13. **Deployment:** Is the target environment local Docker only, AWS, or
    another platform?

## 18. Assumptions for the First Implementation

Until the open questions are answered, the implementation plan can use
these provisional assumptions:

-   The initial corpus is small (approximately 40 documents).
-   Documents are uploaded manually by an authorized administrator.
-   Each document has one or more explicit allowed teams.
-   A `General` team or equivalent access group represents company-wide
    documents.
-   API keys map to server-side clients and team memberships.
-   PostgreSQL stores document metadata, extracted sections, chunks,
    embeddings, and audit events.
-   Original files are stored separately from extracted text, using a
    configurable storage adapter.
-   The LLM, embedding model, and reranker are configured through
    environment variables.
-   Only active document versions are used for normal question answering
    in the first release.
-   The same authorization and knowledge services are reused by REST and
    MCP.
-   The system returns a generic response when a resource is missing or
    inaccessible.
-   The first release prioritizes correctness, access isolation,
    citations, and a demonstrable end-to-end flow over advanced
    administration features.

## 19. Acceptance Criteria

The first release is acceptable when all of the following are
demonstrated:

-   [ ] An authorized administrator can upload a supported document.
-   [ ] The document is parsed into sections and chunks with source
    metadata.
-   [ ] Embeddings are stored and searchable using pgvector.
-   [ ] A caller can ask a question through `POST /ask`.
-   [ ] The answer cites the correct document and section.
-   [ ] The system returns an explicit no-answer response for questions
    unsupported by the corpus.
-   [ ] An HR caller cannot retrieve Finance-only content.
-   [ ] A Finance caller cannot retrieve HR-only content.
-   [ ] Supplying a team name in a question cannot change permissions.
-   [ ] Restricted and nonexistent resources produce equivalent external
    responses.
-   [ ] The MCP server exposes `search_knowledge`,
    `get_document_section`, and `list_sources`.
-   [ ] MCP and REST enforce the same authorization rules.
-   [ ] Audit logs capture required metadata without raw API keys or
    restricted content.
-   [ ] The Next.js interface can ask questions and display citations.
-   [ ] Docker Compose starts the required local services.
-   [ ] README, architecture graph, evaluation report, and 4--5 minute
    recording are prepared.

------------------------------------------------------------------------

**Source basis:** The original project brief, "Assessment --- C2 Level"
(2 pages), supplies the problem statement, required retrieval pipeline,
MCP tools, LangGraph workflow, `POST /ask`, security rules, logging
rules, evaluation areas, and submission deliverables. The technology
choices and frontend scope in this document reflect the implementation
stack requested for this project. Items marked as proposed, assumptions,
or open questions are not stated as settled facts in the brief.
