# Secure Knowledge Assistant

The Secure Knowledge Assistant gives employees one place to ask questions
about company documents. It retrieves relevant sections, answers with source
citations, and applies team permissions before restricted content is returned
to the answering model. If the authorized documents do not support an answer,
the assistant responds that it does not know.

## Stack

- Next.js web application
- TypeScript / Express REST API and a stdio MCP server
- LangGraph question-answering workflow
- PostgreSQL with pgvector for authorized vector search
- Ollama for local embeddings and chat by default

## Quick start with Docker

Copy the example environment file, install the local Ollama models, then
start the full stack:

```sh
cp .env.example .env
ollama pull nomic-embed-text
ollama pull llama3:latest
docker compose up --build
```

The web app is at `http://localhost:3000`; the API is at
`http://localhost:4000`. Compose initializes a fresh database, applies
migrations and seed data, and persists PostgreSQL data and uploads in named
volumes. The API container reaches host Ollama at
`http://host.docker.internal:11434`. On Linux, Ollama must listen on an
interface reachable from Docker; set `OLLAMA_HOST` and `QA_LLM_API_URL` in
`.env` if using another reachable endpoint. Do not expose Ollama beyond your
trusted development network.

The seeded users/documents are development examples. Sign in to the web app
with a seeded email, then upload and index an authorized document before
expecting a grounded answer from it.

## Try a question

Create a team-scoped API key. In the Docker stack, run the command in the API
container; it prompts for an active account email and team:

```sh
docker compose exec api yarn db:create-api-key
```

The key is printed once. Keep it private and do not commit it. With Ollama
running and a document uploaded/indexed for that team, call the integration
endpoint:

```sh
curl http://localhost:4000/ask \
  -H 'Content-Type: application/json' \
  -H 'X-API-Key: <generated-api-key>' \
  -d '{"question":"Where can employees find guidance on annual leave?"}'
```

`POST /ask` requires `X-API-Key`; its team scope comes from the key, not the
question or body. The browser uses the same handler through
`POST /api/v1/ask`, authenticated with the `ska_session` cookie from web
login. See [the ask API contract](docs/ask-api.md) for request and response
details.

## Local development without Docker

Install Node.js 22, Yarn, PostgreSQL with the pgvector extension, and Ollama
(or configure compatible embedding/chat providers). Copy `.env.example` to
`.env`, then set `PGHOST=localhost`, `OLLAMA_HOST=http://127.0.0.1:11434`,
and `QA_LLM_API_URL=http://127.0.0.1:11434/v1/chat/completions`. Ensure the
database named by `PGDATABASE` exists and the `PG*` credentials can connect.

```sh
yarn install
npm run db:init
```

Run the API and web app in separate terminals:

```sh
yarn dev:api
yarn dev:web
```

To create a key directly from the host, run `yarn db:create-api-key`; it
prompts for the account email and team. If PostgreSQL is running in Compose
while the API/web are local, use `PGHOST=localhost` for host-run commands.
The root `yarn dev` command starts the complete Docker stack.

## MCP

Generate a team-scoped key as above, put it in `MCP_API_KEY` in your local
`.env`, and start the stdio server:

```sh
PGHOST=localhost yarn mcp:dev
```

The server exposes `search_knowledge`, `get_document_section`, and
`list_sources`. It derives team access from the API key; tool arguments do not
accept a team. Never commit `.env` or share the key. See
[the API README](api/README.md) for MCP setup and more API details.

## Documentation

- [API setup, endpoints, and configuration](api/README.md)
- [Ask API contract](docs/ask-api.md)
- [Architecture diagram](docs/architecture-diagram.md)
- [Manual evaluation protocol and report](docs/evaluation-report.md)
- [Gold evaluation questions](api/evaluation/gold-dataset.json)
