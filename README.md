# Secure Knowledge Assistant

A secure, document-grounded knowledge assistant that helps employees find answers across company documents. It retrieves relevant content, generates answers with source citations, and enforces team-level access controls before restricted content reaches the answering model. When the available evidence does not support an answer, the assistant responds with **“I don't know.”**

## Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Prerequisites](#prerequisites)
- [Configuration](#configuration)
- [Quick start with Docker Compose](#quick-start-with-docker-compose)
- [Database initialization](#database-initialization)
- [Try the knowledge assistant](#try-the-knowledge-assistant)
- [Local development without Docker](#local-development-without-docker)
- [MCP integration](#mcp-integration)
- [Documentation](#documentation)

## Overview

The application indexes PDF, DOCX, and Markdown documents into searchable sections and chunks, creates embeddings, and uses a LangGraph question-answering workflow to retrieve relevant evidence and generate cited responses.

The knowledge service can be accessed through:

- The Next.js web application.
- The REST API.
- MCP clients over Streamable HTTP or stdio.

Access is determined on the server from the authenticated session or API key. A caller cannot choose or override a team while asking a question.

## Architecture

The high-level request and data flow is illustrated below.

![Secure Knowledge Assistant architecture](graphDigram.svg)

The main flow is:

1. Documents are uploaded and processed into sections and searchable chunks.
2. Embeddings are generated and stored in PostgreSQL with pgvector.
3. A user or integration submits a question through the web app, REST API, or MCP.
4. The server resolves the caller's team from the session or API key.
5. The LangGraph workflow retrieves only authorized evidence and generates a grounded answer with citations.
6. If the retrieved evidence does not support an answer, the assistant returns an explicit “I don't know.”

## Technology stack

| Layer | Technology |
| --- | --- |
| Web application | Next.js |
| API and integration layer | TypeScript, Express |
| AI workflow | LangGraph |
| Database and vector search | PostgreSQL, pgvector |
| Local model runtime | Ollama |
| Integration protocol | MCP — Streamable HTTP and stdio |
| Document formats | PDF, DOCX, Markdown |

## Prerequisites

For the Docker-based setup, make sure the following are installed:

- Docker Engine or Docker Desktop.
- Docker Compose v2 (`docker compose` command).
- Ollama, if you are using the default local embedding and chat models.

For local development without Docker, you will also need:

- Node.js 22.
- Yarn.
- PostgreSQL with the pgvector extension.

## Configuration

Create your local environment file:

```bash
cp .env.example .env
```

Review `.env` and update values for your environment. Docker Compose automatically reads this file.

> **Security:** `.env.example` contains development placeholders, not production credentials. Never commit `.env`. Change `PGPASSWORD` and `JWT_SECRET` before using the stack outside a trusted local environment.

### Environment variables

| Variable | Purpose | Local Compose default / notes |
| --- | --- | --- |
| `PGHOST` | PostgreSQL hostname. | `postgres` inside Compose; use `localhost` for host-run commands. |
| `PGPORT` | PostgreSQL port. | `5432` |
| `PGDATABASE` | Database name. | `c2_database` |
| `PGUSER`, `PGPASSWORD` | Database credentials. | `admin` and a placeholder password; update the password as appropriate. |
| `WEB_ORIGIN` | Allowed browser origin for credentialed CORS. | `http://localhost:3000` |
| `NEXT_PUBLIC_API_URL` | API URL used by browser requests. | `http://localhost:4000` |
| `API_INTERNAL_URL` | API URL used by the web server inside Compose. | `http://api:4000` |
| `API_HOST`, `PORT` | API bind address and port. | Compose binds to `0.0.0.0:4000`. |
| `DOCUMENT_STORAGE_DIR` | Private storage directory for uploaded originals. | `/workspace/.data/document-storage` in the API container; persisted through a Compose volume. |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Session signing secret and token lifetime. | Set a strong private secret; token lifetime defaults to 8 hours. |
| `OLLAMA_HOST` | Ollama endpoint for local embeddings and chat. | `http://host.docker.internal:11434` from Compose; use `http://127.0.0.1:11434` for host-run services. |
| `QA_LLM_API_URL`, `QA_LLM_MODEL`, `QA_LLM_API_KEY` | Optional OpenAI-compatible chat-completions provider. | Compose defaults to Ollama's chat endpoint and `llama3:latest`; the API key is optional. |
| `EMBEDDING_API_URL`, `EMBEDDING_MODEL`, `EMBEDDING_API_KEY` | Optional OpenAI-compatible embedding provider. | Leave URL and model blank to use Ollama. Configure both URL and model to use another provider. |
| `MCP_API_KEY` | Credential for the local MCP stdio process. | Leave blank unless using stdio; provide a generated team-scoped API key when required. |
| `DEMO_LOGIN_ENABLED`, `DEMO_USER_PASSWORD` | Demo-login settings present in the example environment and Compose configuration. | The current application code does not consume these variables. `/auth/login` accepts an active user's email without a password; do not treat this as production authentication. |

**Host vs. container networking**

- Services running inside Docker Compose should use `PGHOST=postgres`.
- Commands and services running directly on your host should use `PGHOST=localhost`.
- The API container reaches host Ollama through `http://host.docker.internal:11434`.

## Quick start with Docker Compose

### 1. Configure the environment

```bash
cp .env.example .env
```

Update the database password, JWT secret, and any provider settings in `.env`.

### 2. Start Ollama models

If you are using the default local Ollama configuration, make sure Ollama is running and pull the configured models:

```bash
ollama pull nomic-embed-text
ollama pull llama3:latest
```

If you use a different model provider, configure the corresponding environment variables instead.

### 3. Start the application

```bash
docker compose up --build
```

Docker Compose starts PostgreSQL, runs database initialization, and starts the API after initialization completes successfully. The web application is then available at:

| Service | URL |
| --- | --- |
| Web application | <http://localhost:3000> |
| REST API | <http://localhost:4000> |
| MCP — Streamable HTTP | <http://localhost:4000/mcp> |

The PostgreSQL data and uploaded documents are stored in persistent Docker volumes.

## Database initialization

Database initialization is integrated into the Docker Compose startup flow.

### Automatic initialization

When you run:

```bash
docker compose up --build
```

Compose starts the database and runs the `db-init` service automatically. The initializer prepares the database with the application's required schema and configured default/demo data, including:

- Base database schema and pending schema migrations.
- The `api/databases/data.sql` data snapshot.
- Demo users.
- Embeddings for the seeded demo documents.

The API starts only after the initialization service succeeds. Keep the configured embedding provider (Ollama or your configured alternative) reachable during initialization.

### Run initialization manually

You can also trigger the initializer on demand using the manual Compose profile:

```bash
docker compose --profile manual run --build --rm db-init
```

This is useful when you want to rerun the initialization service independently of the normal application startup.

### Re-run migrations or the data snapshot

For an already initialized database, you can run the schema migration and data snapshot commands separately from the API container:

```bash
docker compose exec api npm run db:migrate
docker compose exec api npm run migrate
```

If you have changed `api/databases/data.sql`, rebuild the one-off API image before running the import:

```bash
docker compose run --build --rm api npm run migrate
```

**Important data behavior:** The data import is a one-time transactional snapshot recorded in the database. If it has already been applied, a subsequent run skips it. Editing `data.sql` does not update existing rows or perform an upsert. Do not delete the migration marker or reset a populated database unless you intentionally want to reload the snapshot.

### Ollama connectivity on Linux

The API container uses `http://host.docker.internal:11434` to reach Ollama on the host. On Linux, ensure Ollama listens on an interface reachable from Docker. If you use another reachable endpoint, update `OLLAMA_HOST` and `QA_LLM_API_URL` in `.env`.

Do not expose Ollama beyond your trusted development network.

### Demo data

The seeded users and documents are development examples. Sign in to the web application with a seeded email, then upload and index an authorized document before expecting a grounded answer from it.

## Try the knowledge assistant

You can test the integration API using a team-scoped API key.

### 1. Create an API key

Run the following command in the API container:

```bash
docker compose exec api yarn db:create-api-key
```

The command prompts for an active account email and a team. The generated key is displayed once, so store it securely.

### 2. Ask a question

Make sure Ollama (or your configured model provider) is running and that the selected team has an uploaded and indexed document. Then call the endpoint:

```bash
curl http://localhost:4000/ask \
  -H 'Content-Type: application/json' \
  -H 'X-API-Key: <generated-api-key>' \
  -d '{"question":"Where can employees find guidance on annual leave?"}'
```

`POST /ask` requires the `X-API-Key` header. The team scope is derived from the API key, not from the request body.

The browser uses the same question handler through `POST /api/v1/ask`, authenticated by the `ska_session` cookie established during web login.

See the [API specification](docs/api-spec.md) for request and response details.

## Local development without Docker

Use this workflow when you want to run the API and web application directly on your machine while PostgreSQL and other dependencies are available locally.

### 1. Install dependencies

Install Node.js 22, Yarn, PostgreSQL with pgvector, and Ollama (unless you are using compatible hosted providers).

### 2. Configure the environment

```bash
cp .env.example .env
```

For host-run services, configure the relevant connection values:

```dotenv
PGHOST=localhost
OLLAMA_HOST=http://127.0.0.1:11434
QA_LLM_API_URL=http://127.0.0.1:11434/v1/chat/completions
```

Ensure that the database named by `PGDATABASE` exists and that the configured `PG*` credentials can connect to it.

### 3. Install packages and initialize the database

```bash
yarn install
npm run db:init
```

### 4. Start the API and web application

Run these commands in separate terminals:

```bash
yarn dev:api
```

```bash
yarn dev:web
```

To create an API key directly from the host:

```bash
yarn db:create-api-key
```

The command prompts for the account email and team. If PostgreSQL is running in Compose while the API and web app run on the host, use `PGHOST=localhost` for host-run commands.

The root `yarn dev` command starts the complete Docker Compose stack.

## MCP integration

The API exposes a Streamable HTTP MCP endpoint at:

```text
http://localhost:4000/mcp
```

Generate a team-scoped API key as described in [Try the knowledge assistant](#try-the-knowledge-assistant), then configure your MCP client to send it as a Bearer token or in the `X-API-Key` header.

The endpoint validates the key against the database and binds each MCP session to that key. As a result, each user/team can access only its authorized documents.

The local stdio transport is also available:

```bash
MCP_API_KEY=<generated-api-key> \
PGHOST=localhost yarn mcp:dev
```

The MCP server exposes these tools:

- `search_knowledge`
- `get_document_section`
- `list_sources`

Team access is derived from the API key. Tool arguments do not accept a team identifier.

> **Security:** Never commit `.env` or share API keys. Do not expose the MCP endpoint outside a trusted network without HTTPS.

See the [API README](api/README.md) for MCP setup and additional API details.

## Documentation

- [API setup, endpoints, and configuration](api/README.md)
- [API specification](docs/api-spec.md)
- [Architecture documentation](docs/architecture.md)
- [Requirement analysis](docs/requirement-analysis.md)
- [Architecture diagram source image](graphDigram.svg)
- [Gold evaluation questions](api/evaluation/gold-dataset.json)
