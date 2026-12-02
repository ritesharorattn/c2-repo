# Ask API

`POST /api/v1/ask` accepts a question and returns the closest matching
authorized document chunk. The team scope comes only from the API key in
`X-API-Key`; request fields cannot select a team or role.

```http
POST /api/v1/ask
X-API-Key: <api-key>
Content-Type: application/json
```

```json
{ "question": "What is the annual leave policy?" }
```

The body must contain only a non-empty `question` string of at most 2,000
characters. A successful response contains `result`, which is either `null` or
the best matching chunk with source and section metadata. Search includes only
active document versions accessible to the authenticated team.

See [authentication and authorization](./authentication-authorization.md) for
key provisioning and permission rules.
