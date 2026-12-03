# Browser sessions, API keys, and team authorization

## Authentication

The React UI loads available users from `GET /api/v1/users` and signs in by
selecting an email with `POST /auth/login`. It restores the current session
with `GET /auth/me`. The API sets an `HttpOnly` `ska_session`
cookie and does not expose the JWT to browser JavaScript. Browser requests call
the API directly using `credentials: "include"`; credentialed CORS is limited
to `WEB_ORIGIN`. Logout clears the API cookie.

The server resolves the selected email and team from the database; it ignores
frontend-supplied IDs, teams, and roles. The login page displays active users
returned by the API.

The MCP stdio server uses a generated API key from `MCP_API_KEY`; direct API
clients may send the same key as `Authorization: Bearer ska_…` or
`X-API-Key: ska_…`. Browser requests use the JWT cookie directly with the API.
Set `NEXT_PUBLIC_API_URL` to the backend URL; in development, use `localhost`
for both the UI and API host.

Keys are generated with cryptographically secure randomness and stored only as
SHA-256 digests. Validation checks the digest with a constant-time comparison,
key activation and expiration, user activation, and the user's membership in
the team associated with that key. The server attaches `userId`, `teamId`, and
`apiKeyId` (plus display identity) to the request. The key's team is the only
team context used by API and MCP authorization.

Keys may be independently activated/deactivated, and revocation permanently
marks the key revoked while retaining its audit linkage. Users may hold
multiple keys. Creating a key through the API binds
it to the current authenticated team; initial keys are provisioned with
`npm run db:create-api-key`. Plaintext is shown only once and must never be
stored in the database, source control, or logs.
For direct API and MCP requests, the API key's team is the authorization scope.
For browser requests, the validated JWT cookie supplies the user's team scope.

## Document authorization

The `document_permissions` table stores view, edit, and delete permissions per
document and team. All-scope documents are viewable by any authenticated team;
restricted documents require a matching `can_view` permission. Edit and delete
always require the corresponding permission. There is no administrator or
cross-team bypass.

Document listing, preview, section retrieval, editing, deletion, and knowledge
retrieval enforce these checks in backend services. Missing and inaccessible
document/section reads return the same `404 {"error":"Not found"}` response.
`POST /ask` requires `X-API-Key`; team scope comes from that key. `POST
/api/v1/ask` uses the browser JWT (`ska_session` cookie or Bearer JWT); team
scope comes from the logged-in user. MCP search uses `MCP_API_KEY` with the same
rules as REST keys. Other browser API calls may use the JWT cookie. Team IDs in
bodies, query parameters, questions, or MCP arguments are not used to establish
identity or scope.

## Audit logging and setup

`POST /api/v1/ask` and each MCP tool call record a server-generated request ID,
client ID (API key ID when present, otherwise user ID), authenticated team,
tool/route, outcome, duration, and timestamp. Query inputs are stored only as
`sha256:<hex>` digests in `audit_logs.query_text`; raw questions and tool
arguments are not persisted. API keys and retrieved document chunks are never
written to audit logs. Audit insert failures are reported explicitly and MCP
withholds the tool result if its audit record cannot be stored.

Apply `api/databases/dbSchema.sql`, run `npm run db:migrate`, apply
`api/databases/data.sql`, and run `npm run db:seed-demo-users`. Migrations are
additive and do not drop tables or delete existing rows. See
[the API README](../api/README.md) for demo login, API key provisioning, MCP
setup, and environment configuration.
