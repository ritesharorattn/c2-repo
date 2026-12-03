# Pending agent prompts — C2 Secure Knowledge Assistant

Use **one step at a time**. After each step:

1. Ask the agent to summarize changed files and how to verify manually.
2. Review the diff against the **Review checklist**.
3. Paste the next prompt only when satisfied.

**Do not ask the agent to add or update automated test cases** unless you explicitly request that in a separate task.

**Source of truth:** Assessment brief (`Assessment.pdf` / `Assessment_1.pdf`).

**Repo:** TypeScript in `api/` and `web/`; follow existing `api/src` patterns; minimal scope per step.

---

## Assessment completion (last reviewed: Dec 2026, post–Docker fix)

**Submission-ready overall:** ~**78–82%**  
**Core product (search, ACL, Q&A, MCP, Docker stack):** ~**92%**

### “What to Build” (Assessment §What to Build)

| # | Requirement | Status | Notes |
|---|-------------|--------|--------|
| 1 | Retrieval: sections, metadata, embeddings, rerank | **Done** | Ingestion, `searchAuthorized()`, pgvector, `VECTOR(1536)` |
| 2 | MCP: 3 tools; team from API key | **Done** | `api/mcp/server.ts`, `MCP_API_KEY`, `yarn mcp:dev` |
| 3 | LangGraph: rewrite once, cite, refuse | **Done** | `qaService.ts`; Ollama defaults when `QA_LLM_*` unset |
| 4 | `POST /ask` + API key + Docker | **Done*** | `POST /ask` → `X-API-Key`; UI → `POST /api/v1/ask` (session). `compose.yaml`: postgres + `db-init` + api + web |
| 5 | Evaluation report | **Not done** | No `docs/evaluation-report.md`, no `api/evaluation/gold-dataset.json` |

\*Assessment asks for API-key `POST /ask` and `docker compose up` — both satisfied. Browser uses `/api/v1/ask` (extra, not a substitute for integration `/ask`).

### Rules

| Rule | Status |
|------|--------|
| Server-side access control | **Done** |
| Generic not found (404) | **Done** |
| Log every call (safe) | **Done** for ask routes + MCP (SHA-256 query digests in `audit_logs`) |

### Deliverables

| Item | Status |
|------|--------|
| Code repository | **Strong** |
| README + architecture diagram | **Gap** — `api/README.md` only; **no root `README.md`**; **no `docs/architecture-diagram.md`** |
| Docker setup (`docker compose up`) | **Done** — verify: health, web :3000, api :4000, `db-init` completes (VECTOR migration fixed) |
| 4–5 min screen recording | **You** — no `docs/demo-script.md` yet |

### Corpus & demo realism

| Item | Status |
|------|--------|
| ~40 documents (brief background) | **Gap** — seed has a handful of sample docs; upload pipeline supports more |
| Chat UI (`status`, `answer`, citations) | **Done** |

---

## Progress snapshot — remaining work

| Step | Focus | Status |
|------|--------|--------|
| 1 | Submission docs (README, diagram, **evaluation**) | **Pending** |
| 2 | Demo script + recording prep | **Pending** |

**Optional verify:** `docker compose up --build` on a clean machine; Ollama on host for embeddings/LLM from api container (`host.docker.internal`).

**Suggested order:** **Step 1** → **Step 2** → record video.

---

## Step 1 — README, architecture diagram, evaluation report

### Title
Submission docs: setup, diagram, and evaluation write-up.

### Prompt
**Root `README.md`**

- Problem statement (from Assessment), stack, **`docker compose up --build`** quick start, Ollama on host for Docker stack, local dev without Docker, API keys (`yarn db:create-api-key`), `POST /ask` (`X-API-Key`) vs `POST /api/v1/ask` (browser cookie), MCP (`yarn mcp:dev`, `MCP_API_KEY`), links to `api/README.md` and `docs/ask-api.md`.

**`docs/architecture-diagram.md`**

- Mermaid: Web, Express API, MCP stdio, LangGraph (`qaService`), Postgres/pgvector, `db-init`, auth (`api_keys` + JWT), audit, retrieval, document storage.

**`docs/evaluation-report.md`** + **`api/evaluation/gold-dataset.json`**

- Questions: general, HR-only, Finance-only, unanswerable, cross-team probes (no restricted body text in report).
- Manual runs against `POST /ask` with team keys; sections: **retrieval accuracy**, **answer accuracy**, **authorization**.

No new test files.

### Review checklist

- [ ] Root README is enough to run `docker compose up --build` and try one question.
- [ ] Diagram matches implemented services.
- [ ] Evaluation report references gold dataset and covers retrieval + answer accuracy.

---

## Step 2 — Demo script and optional chat polish

### Title
4–5 minute recording outline.

### Prompt
**`docs/demo-script.md`**

- Timed outline: `docker compose up` → login → grounded ask + citation → `I don't know.` → HR vs Finance isolation → `POST /ask` with key → MCP tools → mention evaluation + diagram.
- Sample questions from seeded docs; blur keys in recording.

**Optional:** citation click opens API document viewer by UUID; refresh chat page copy (still mentions “excerpt” in places).

No new test files.

### Review checklist

- [ ] Script covers all Assessment deliverables.
- [ ] Chat UX verified for `answered` and `unknown`.

---

## Docker — verify only (implemented)

**In repo:** `compose.yaml` (postgres, `db-init`, api, web), `api/src/database/initialize.ts`, `yarn dev` → `docker compose up --build`.

**Checklist**

- [ ] `db-init` exits 0 (migrations include `VECTOR(1536)` fix).
- [ ] `GET http://localhost:4000/health` → OK; web on :3000.
- [ ] Ask works with Ollama reachable from api container.

---

## Optional later (out of band)

| Title | When |
|-------|------|
| Expand seeded corpus (~40 docs) | Stronger evaluation demo |
| `docs/audit.md` | Separate audit policy doc |
| MCP per-request Bearer | Per-user keys in Claude Desktop |
| Automated regression tests | Explicit milestone |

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
| Web Q&A UX | Done |
| `docker compose up` | Done (verify) |
| Root README + graph diagram | Step 1 |
| Evaluation report (req. #5) | Step 1 |
| Demo / recording script | Step 2 |
| Screen recording file | You (submit) |
| ~40 document corpus | Optional |

---

## Copy-paste — next prompt (Step 1)

```text
Implement Step 1 from docs/pendingPrompt.md: root README.md, docs/architecture-diagram.md, docs/evaluation-report.md, and api/evaluation/gold-dataset.json. Summarize changed files and how to verify. Do not add test files.
```