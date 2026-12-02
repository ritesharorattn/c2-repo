# PostgreSQL and pgvector

The API uses PostgreSQL through the `pg` driver. A shared connection pool is
configured from `PG*` environment variables, and database calls should use
the parameterized `query` helper rather than interpolating values into SQL.
For example:

```ts
await query("SELECT id FROM documents WHERE id = $1", [documentId]);
```

No application tables are created in this step. The migration runner creates
only its `schema_migrations` ledger and applies the versioned pgvector
extension migration.

## Local Docker setup

1. Copy `.env.example` to `.env`.
2. Set `PGPASSWORD` in `.env` to a unique, randomly generated secret. Do not
   commit `.env`.
3. Start the stack with `docker compose up --build`.

Compose starts PostgreSQL with pgvector, waits for its readiness check, runs
pending migrations, and then starts the API and web app. PostgreSQL is
published only on `127.0.0.1:5432`. If that port is already in use, change
both `PG_HOST_PORT` and `PGPORT` in `.env` to the same available port.

For an API running directly on the host, start only PostgreSQL with
`corepack yarn install` to install the root dependencies, then run
`docker compose up -d db`. Run `npm run db:migrate` and `npm run dev:api` in
separate terminals. The `.env` settings use `localhost` for this host-based
workflow.

## Health checks

- PostgreSQL's container health check uses `pg_isready`.
- `GET /health` checks that the API process is running.
- `GET /health/db` checks database connectivity and whether `vector` is
  installed. It returns HTTP 200 only when both checks pass.

After startup, verify it with:

```sh
curl --fail http://localhost:4000/health/db
```

The expected response is:

```json
{"status":"ok","database":"ok","pgvector":"available"}
```

## Migrations

Run pending migrations with `npm run db:migrate`. SQL files in
`api/database/migrations/` are applied in filename order, each within its own
transaction. The runner serializes concurrent migration attempts with a
PostgreSQL advisory lock and stores each migration's filename and SHA-256
checksum in `schema_migrations`. Applied migration files must remain
unchanged; add a new numbered SQL file for future schema changes.
