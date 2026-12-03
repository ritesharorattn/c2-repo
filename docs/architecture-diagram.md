# Architecture

```mermaid
flowchart LR
  Browser["Next.js web app"]
  RestClient["REST client"]
  McpClient["MCP-compatible client"]
  WebAPI["Express API<br/>POST /ask, /api/v1/ask"]
  McpServer["MCP stdio server<br/>search_knowledge · get_document_section · list_sources"]
  Auth["Authentication<br/>api_keys + JWT session"]
  QA["LangGraph workflow<br/>qaService"]
  Retrieval["retrievalService<br/>authorized vector search + reranking"]
  Access["accessControl<br/>section and source authorization"]
  Embeddings["Embedding / chat provider<br/>Ollama by default"]
  Postgres[("PostgreSQL + pgvector<br/>documents · sections · chunks · permissions")]
  Audit[("audit_logs")]
  Init["db-init<br/>schema · migrations · seed data"]
  Storage[("document_storage volume")]

  Browser -->|"cookie: POST /api/v1/ask"| WebAPI
  RestClient -->|"X-API-Key: POST /ask"| WebAPI
  McpClient <-->|"stdio tools"| McpServer

  WebAPI --> Auth
  McpServer --> Auth
  Auth -->|"api_keys / users / user_teams"| Postgres
  WebAPI --> QA
  QA --> Retrieval
  McpServer --> Retrieval
  McpServer --> Access
  WebAPI --> Access
  Retrieval -->|"query embedding"| Embeddings
  QA -->|"answer or one rewrite"| Embeddings
  Retrieval -->|"team-filtered SQL"| Postgres
  Access -->|"permission checks"| Postgres
  WebAPI -->|"route outcome + timing"| Audit
  McpServer -->|"tool outcome + timing"| Audit
  Audit --> Postgres
  Init -->|"fresh schema, migrations, seeds"| Postgres
  WebAPI -->|"uploaded source files"| Storage
```

The API and MCP server share the authorization, retrieval, and audit services.
Team scope is established by the authenticated key or session; the retrieval
query applies that scope before candidate chunks are returned. The Q&A graph
checks evidence, may rewrite the search query once, then generates a cited
answer or refuses when evidence is insufficient. Uploaded files live in the
document-storage volume; document metadata, sections, vectors, permissions,
and audit records live in PostgreSQL.
