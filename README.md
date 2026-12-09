# Secure Knowledge Assistant

The Secure Knowledge Assistant gives employees one place to ask questions
about company documents. It retrieves relevant sections, answers with source
citations, and applies team permissions before restricted content is returned
to the answering model. If the authorized documents do not support an answer,
the assistant responds that it does not know.

## About

The application indexes PDF, DOCX, and Markdown documents into sections and
searchable chunks, then generates embeddings for retrieval. A LangGraph
question-answering workflow uses authorized evidence to produce cited answers
or an explicit “I don't know.” The same knowledge service is available to the
web app, REST integrations, and MCP clients. Team scope is resolved by the
server from the authenticated session or API key; callers cannot select a team
in a question.

## Stack

- Next.js web application
- TypeScript / Express REST API with Streamable HTTP MCP and stdio support
- LangGraph question-answering workflow
- PostgreSQL with pgvector for authorized vector search
- Ollama for local embeddings and chat by default

## Environment configuration

Copy `.env.example` to `.env` and update values for your machine. Docker Compose
reads `.env`; do not commit it or put real credentials in source control.
`.env.example` contains local-development placeholders, not production
secrets. In particular, change `PGPASSWORD` and `JWT_SECRET` before using the
stack beyond a trusted local environment.

| Variable | Purpose | Local Compose default / notes |
| --- | --- | --- |
| `PGHOST` | PostgreSQL hostname. | `postgres` inside Compose; use `localhost` for commands run directly on the host. |
| `PGPORT` | PostgreSQL port. | `5432` |
| `PGDATABASE` | Database name. | `c2_database` |
| `PGUSER`, `PGPASSWORD` | Database credentials. | `admin` and a placeholder password; replace the password as appropriate. |
| `WEB_ORIGIN` | Allowed browser origin for credentialed CORS. | `http://localhost:3000` |
| `NEXT_PUBLIC_API_URL` | API URL used by browser requests. | `http://localhost:4000` |
| `API_INTERNAL_URL` | API URL used by the web server inside Compose. | `http://api:4000` |
| `API_HOST`, `PORT` | API bind address and port. | Compose uses `0.0.0.0:4000`. |
| `DOCUMENT_STORAGE_DIR` | Private directory for uploaded originals. | `/workspace/.data/document-storage` in the API container; persisted by a Compose volume. |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Session signing secret and optional token lifetime. | Set a strong private secret; token lifetime defaults to 8 hours. |
| `OLLAMA_HOST` | Ollama endpoint used for default local embeddings and chat. | `http://host.docker.internal:11434` from Compose; use `http://127.0.0.1:11434` for host-run services. |
| `QA_LLM_API_URL`, `QA_LLM_MODEL`, `QA_LLM_API_KEY` | Optional OpenAI-compatible chat-completions provider. | Compose defaults to Ollama's chat endpoint and `llama3:latest`; the key is optional. |
| `EMBEDDING_API_URL`, `EMBEDDING_MODEL`, `EMBEDDING_API_KEY` | Optional OpenAI-compatible embedding provider. | Leave URL and model blank to use Ollama; configure both URL and model together to use another provider. |
| `MCP_API_KEY` | Credential for the local MCP stdio process. | Leave blank unless running the stdio transport; use a generated team-scoped key. |
| `DEMO_LOGIN_ENABLED`, `DEMO_USER_PASSWORD` | Present in the example environment file and Compose configuration. | The current application code does not consume these variables; `/auth/login` accepts an active user's email without a password. Do not treat this as production authentication. |

When running the API/web directly on the host while PostgreSQL is in Compose,
set `PGHOST=localhost`. For services inside Compose, keep `PGHOST=postgres`.

## Quick start with Docker

Copy and configure the environment file, install the local Ollama models, then
start the web app, API, and PostgreSQL:

```sh
cp .env.example .env
ollama pull nomic-embed-text
ollama pull llama3:latest
docker compose up --build
```

The web app is at `http://localhost:3000`; the API is at
`http://localhost:4000`, including the MCP endpoint at
`http://localhost:4000/mcp`. Compose waits for PostgreSQL, runs the database
initializer, and starts the API only after initialization succeeds.

### Database initialization

`docker compose up --build` runs the initializer automatically. It applies the
base schema when needed, pending schema migrations, the
`api/databases/data.sql` snapshot, demo users, and embeddings for the seeded
demo documents. Keep the configured embedding provider reachable while it
runs.

You can also run the initializer manually:

```sh
docker compose run --build --rm db-init
```

PostgreSQL data and uploaded files persist in named volumes.

For an already initialized database, run schema migrations and the data
snapshot separately from the API container:

```sh
docker compose exec api npm run db:migrate
docker compose exec api npm run migrate
```

If you edited `api/databases/data.sql`, rebuild the one-off API image so the
command uses the updated file:

```sh
docker compose run --build --rm api npm run migrate
```

The data import is a one-time transactional snapshot recorded in the database.
If it has already been applied, a later run skips it; editing `data.sql` does
not update existing rows or act as an upsert. Do not delete the migration
marker or reset a populated database unless you intentionally want to reload
the snapshot.

The API container reaches host Ollama at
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
login. See the [API specification](docs/api-spec.md) for request and response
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

The API exposes a Streamable HTTP MCP endpoint at
`http://localhost:4000/mcp` when the Docker stack is running. Generate a
team-scoped API key as above and configure your MCP client to send it as a
Bearer token (or `X-API-Key`). The endpoint validates the key against the database and binds
each MCP session to that key, so each user/team sees only authorized documents.
Do not expose this endpoint outside a trusted network without HTTPS.

The stdio transport is still available for local MCP clients:

```sh
MCP_API_KEY=<generated-api-key> \
PGHOST=localhost yarn mcp:dev
```

The server exposes `search_knowledge`, `get_document_section`, and
`list_sources`. It derives team access from the API key; tool arguments do not
accept a team. Never commit `.env` or share the key. See
[the API README](api/README.md) for MCP setup and more API details.

## Documentation

- [API setup, endpoints, and configuration](api/README.md)
- [API specification](docs/api-spec.md)
- [Architecture](docs/architecture.md)
- [Requirement analysis](docs/requirement-analysis.md)
- [HR app flow diagram](graphDigram.svg)
- [Gold evaluation questions](api/evaluation/gold-dataset.json)
