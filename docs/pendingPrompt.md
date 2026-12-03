# Pending agent prompts — C2 Secure Knowledge Assistant

Use **one step at a time**. After each step:

1. Ask the agent to summarize changed files and how to verify manually.
2. Review the diff against the **Review checklist**.
3. Paste the next prompt only when satisfied.

**Do not ask the agent to add or update automated test cases** unless you explicitly request that in a separate task.

**Source of truth:** Assessment brief (`Assessment.pdf` / `Assessment_1.pdf`).

**Repo:** TypeScript in `api/` and `web/`; follow existing `api/src` patterns; minimal scope per step.

---

## Assessment completion (last reviewed: Dec 2026)

**Submission-ready overall:** ~**65–70%**  
**Core product (search, ACL, Q&A, MCP):** ~**90%**

### “What to Build” (Assessment §What to Build)

| # | Requirement | Status | Notes |
|---|-------------|--------|--------|
| 1 | Retrieval: sections, metadata, embeddings, rerank | **Done** | `retrievalService.searchAuthorized()`, ingestion, pgvector |
| 2 | MCP: 3 tools; team from API key | **Done** | `api/mcp/server.ts`, `MCP_API_KEY`, `yarn mcp:dev` |
| 3 | LangGraph: rewrite once, cite, refuse | **Done** | `qaService.ts` (node `synthesize`; Ollama defaults for dev LLM) |
| 4 | `POST /ask` + API key + Docker | **Partial** | `POST /ask` (`X-API-Key`); `POST /api/v1/ask` (JWT cookie for UI). **Compose:** Postgres only — no api/web one-command stack |
| 5 | Evaluation report | **Not done** | No `docs/evaluation-report.md`, no gold dataset |

### Rules

| Rule | Status |
|------|--------|
| Server-side access control | **Done** |
| Generic not found (404) | **Done** |
| Audit calls (no keys/content in logs) | **Done** for `POST /ask` paths + MCP |

### Deliverables

| Item | Status |
|------|--------|
| Code repository | **Strong** (API, web, MCP) |
| README + architecture diagram | **Partial** — `api/README.md` only; no root `README.md`; no `docs/architecture-diagram.md` |
| `docker compose up` full stack | **Not done** |
| Screen recording (4–5 min) | **Your task** — no `docs/demo-script.md` yet |

### Extras (not strictly graded but in repo)

- Next.js UI, login, documents, admin, ingestion
- Chat uses **`/api/v1/ask`** + `{ status, answer, citations }` (`workspace-pages.tsx`)
- Seeded corpus still small vs ~40 documents in brief

---

## Progress snapshot — remaining agent steps

| Step | Focus | Status |
|------|--------|--------|
| 1 | Docker Compose (full stack) | **Pending** |
| 2 | README, diagram, evaluation | **Pending** |
| 3 | Demo script (+ citation UX polish) | **Partial** — chat contract done; `docs/demo-script.md` missing |

**Suggested order:** **1** → **2** → **3**.

---

## Step 1 — Docker Compose and database bootstrap

### Title
One-command local stack (`docker compose up`).

### Prompt
Deliver Assessment Docker packaging. **Current gaps:** `compose.yaml` only runs Postgres; healthcheck uses `-d ai_database` but `POSTGRES_DB` is `c2_database`; `Dockerfile` api/web targets are not referenced from Compose.

- `compose.yaml`: **postgres** (pgvector) + **api** + **web** using `Dockerfile` targets `api` and `web`; api `depends_on` postgres with `condition: service_healthy`.
- Fix healthcheck: `pg_isready -U admin -d c2_database` (match `POSTGRES_DB`).
- Init on fresh volume: apply `api/databases/dbSchema.sql`, `npm run db:migrate`, and `api/databases/data.sql` (init container, entrypoint script, or documented single command invoked automatically once).
- Env: wire `.env.example` — `PG*`, `WEB_ORIGIN`, `NEXT_PUBLIC_API_URL` / internal API URL for web→api, Ollama host for embeddings (`host.docker.internal` or documented), optional `QA_LLM_*`, `EMBEDDING_*` (defaults to local Ollama when unset).
- Volume for Postgres data and `DOCUMENT_STORAGE_DIR` (or equivalent) for uploads.
- Root `package.json` `dev` script should remain `docker compose up --build` and actually start the full stack.

Keep `api/src/database/migrate.ts` as the migration runner. Do not commit real secrets. No new test files.

### Review checklist

- [ ] `docker compose up --build` → `GET http://localhost:4000/health` OK, web on 3000 loads.
- [ ] Fresh volume: schema + migrations + seed without manual `psql`.
- [ ] `POST /ask` (with `X-API-Key`) and `/api/v1/ask` (cookie) work when Ollama/LLM reachable from api container.

---

## Step 2 — README, architecture diagram, evaluation report

### Title
Submission docs: setup, diagram, and evaluation write-up.

### Prompt
**Root `README.md`**

- Problem statement (from Assessment), stack, **`docker compose up`** quick start, local dev without Docker, Ollama/embeddings + optional `QA_LLM_*`, API keys (`yarn db:create-api-key`), `POST /ask` vs `POST /api/v1/ask`, MCP (`yarn mcp:dev`, `MCP_API_KEY`), links to `api/README.md` and `docs/ask-api.md`.

**`docs/architecture-diagram.md`**

- Mermaid: Web, Express API, MCP stdio, LangGraph (`qaService`), Postgres/pgvector, auth (`api_keys` + JWT cookie), audit, retrieval pipeline, document storage.

**`docs/evaluation-report.md`** + **`api/evaluation/gold-dataset.json`**

- Questions: general, HR-only, Finance-only, unanswerable, cross-team probes (IDs only in report—no restricted section text).
- Method: manual runs against `POST /ask` with team-specific keys; note retrieval hit rate and answer correctness qualitatively.
- Sections: **retrieval accuracy**, **answer accuracy**, **authorization** (404 / no leakage).

No new test files.

### Review checklist

- [ ] README alone is enough to run the stack after Step 1.
- [ ] Diagram matches implemented services.
- [ ] Evaluation report has both retrieval and answer sections and references the gold file.

---

## Step 3 — Demo script and chat polish

### Title
4–5 minute recording outline + optional citation navigation.

### Prompt
**`docs/demo-script.md`**

- Timed 4–5 min outline: grounded ask with citation → unanswerable (`I don't know.`) → second team/key isolation → MCP (`yarn mcp:dev`) glimpse → `docker compose up`.
- Sample questions tied to `data.sql` seeded docs; note blurring API keys in recording.
- Mention evaluation report and architecture diagram paths.

**Optional polish** (only if broken in manual test):

- Citation click from chat should open API-backed document viewer with correct section when `onOpenDocument` supports UUID doc IDs.
- Page copy still says “excerpt” in places — align with grounded answer + citations.

**Already done (verify only):** `workspace-pages.tsx` parses `status`, `answer`, `citations[]`; shows `I don't know.` for `unknown`.

No new test files.

### Review checklist

- [ ] Chat shows answer text for `unknown` and `answered`.
- [ ] Citations navigate to allowed sections when API docs exist.
- [ ] Demo script lists Assessment deliverables (repo, diagram, Docker, API, MCP, evaluation, recording).

---

## Optional later (out of band)

| Title | When |
|-------|------|
| Expand seeded corpus (~40 docs) | If demo/eval needs more than `data.sql` samples |
| `docs/audit.md` | Separate audit policy doc |
| MCP per-request Bearer (not only `MCP_API_KEY` env) | Claude Desktop per-user keys |
| Secure document upload hardening | API-key-only upload |
| Automated security/regression tests | Explicit testing milestone |

---

## Quick reference — Assessment → status

| Assessment item | Status |
|-----------------|--------|
| Retrieval + rerank | Done |
| MCP: 3 tools | Done |
| LangGraph; cite; refuse; one rewrite | Done |
| `POST /ask` (API key) | Done |
| Server ACL + generic 404 | Done |
| Safe audit logging | Done |
| Web Q&A UX (`/api/v1/ask`) | Done |
| `docker compose up` (full stack) | Step 1 |
| Root README + graph diagram | Step 2 |
| Evaluation report | Step 2 |
| Demo / recording script | Step 3 |
| ~40 document corpus | Optional |
| Screen recording file | You (submit) |

---

## Copy-paste — next prompt (Step 1)

```text
Implement Step 1 from docs/pendingPrompt.md: full docker compose stack (postgres pgvector + api + web), fix postgres healthcheck to c2_database, automatic schema/migrate/seed on fresh volume, env from .env.example. Summarize changed files and manual verification steps. Do not add test files.
```