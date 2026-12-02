# API — users and API keys

## Endpoints

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/v1/users` | — | Active users for login UI |
| POST | `/auth/login` | — | Email login → HttpOnly JWT cookie + user |
| GET | `/auth/me` | JWT cookie, Bearer, or `X-API-Key` | Current identity |
| POST | `/auth/logout` | — | Clear browser JWT cookie |
| POST | `/api/v1/api-keys` | JWT cookie, Bearer, or `X-API-Key` | Create and return new API key |

Login body: `{ "email": "john@company.com" }`. The API sets an `HttpOnly`
`ska_session` cookie; the JWT is not returned to browser JavaScript. Browser
requests call the API directly with `credentials: "include"`. The API allows
credentialed CORS only from `WEB_ORIGIN`. Development uses `SameSite=Lax`;
production uses `SameSite=None; Secure` for cross-origin deployments.

API key response: `{ "id": "…", "apiKey": "ska_…" }` (plaintext once).
The UI's user menu can request a key from `POST /api/v1/api-keys`; it is shown
once and is not persisted by the browser.

## Headers

- Browser UI: HttpOnly `ska_session` cookie, sent automatically to the API
- MCP/direct API clients: `X-API-Key: ska_…`

## Environment

- `JWT_SECRET` (production, min 16 chars)
- `JWT_EXPIRES_IN` (default `8h`)
- `WEB_ORIGIN` (allowed browser origin; default `http://localhost:3000`)
- `NEXT_PUBLIC_API_URL` (backend URL used by the browser UI; default `http://localhost:4000`)
- PostgreSQL: `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`

## Seed

```sh
yarn db:seed-demo-users
```
