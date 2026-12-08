# luv-social connectors

Connectors for [luv-social](https://app.luv-social.com) on no-code platforms: **n8n**, **Make**, **Zapier**.
MIT licensed. They talk to the public REST API (`/api/v1`, Bearer key) and to REST hooks
(`/api/v1/workspaces/{workspaceId}/webhook-subscriptions`).

## Layout

| Path | What |
|---|---|
| `shared/api-contract.json` | OpenAPI 3.1 of the public API, from `https://app.luv-social.com/openapi.json` (`scripts/refresh-contract.sh`) |
| `shared/idempotency.ts` | `deriveIdempotencyKey(executionId, itemIndex, operation)` — a platform retry sends the same `Idempotency-Key`, so one post |
| `n8n/`, `make/`, `zapier/` | the connectors (added one by one) |

## Rules

- The API key is only ever read from the platform's credentials. No environment variables, no files.
- Every mutation sends a deterministic `Idempotency-Key` (see `shared/idempotency.ts`).
- Subscribing twice with one `Idempotency-Key` answers `409 secret_already_issued`: treat it as "already subscribed".
- Unsubscribing answers `200 { id }`; a missing subscription is `404`.
- Connector UI and docs are English only.

## Development

```sh
pnpm install
pnpm test
pnpm typecheck
```
