# Validate API keys from an application server

A Relay project owner can issue credentials in **Validation Services** on the project page. Create one service per application or deployment. Store its `av_svc_…` token in that application's server-side secret configuration. Relay displays it once and stores its SHA-256 hash. To replace a service token, issue a second one for the same project, switch the application over, then revoke the old service.

The service token grants validation access for exactly one project. Relay derives that project from the authenticated token. The endpoint does not accept a project ID or trust a dashboard session. Customer `av_sk_…` keys cannot authenticate a validation service.

## HTTP contract

Send `POST /api/v1/validate` over HTTPS with the service credential as a Bearer token, `Content-Type: application/json`, and a body of up to 8 KiB.

```json
{
  "apiKey": "<customer API key>",
  "requiredScopes": ["widgets:read"]
}
```

The application server chooses the required scopes for the operation. Use `[]` for an operation that only requires an active key. Relay checks that every requested scope is present using case-sensitive, exact matching. Wildcards have no special meaning. Existing unscoped keys can still authenticate when the required list is empty.

A successful request returns HTTP 200 and only the stable IDs.

```json
{"ok":true,"data":{"keyId":"<key ID>","projectId":"<project ID>"}}
```

Errors have the shape `{"ok":false,"error":{"code":"ACCESS_DENIED"}}`. The endpoint marks every response `Cache-Control: no-store`.

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `INVALID_REQUEST` | Invalid JSON or body fields |
| 401 | `SERVICE_UNAUTHORIZED` | Missing, invalid, or revoked service token |
| 403 | `ACCESS_DENIED` | Key is unusable for this project or operation |
| 413 | `PAYLOAD_TOO_LARGE` | Body exceeds 8 KiB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | JSON content type required |
| 503 | `SERVICE_UNAVAILABLE` | Relay could not complete validation |

Unknown, foreign, revoked, expired, and insufficiently scoped keys share the same denial response. Application servers should fail closed when Relay is unavailable.

## TypeScript example

Copy the dependency-free [client helper](../src/lib/integration/relay-client.ts) and [contract](../src/lib/integration/contract.ts) into a Node 20+ application server. Set `RELAY_ORIGIN` to the Relay deployment's HTTPS origin and `RELAY_SERVICE_TOKEN` to the issued service token. These are consumer settings. The Relay server uses its existing environment variables. The helper allows plain HTTP on loopback for local development and rejects redirects.

```ts
import { createRelayClient } from './relay-client';

const relay = createRelayClient({
  origin: process.env.RELAY_ORIGIN!,
  serviceToken: process.env.RELAY_SERVICE_TOKEN!,
});

export async function listWidgets(request: Request) {
  const customerKey = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!customerKey) return Response.json({ error: 'API key required' }, { status: 401 });

  const result = await relay.validate({
    apiKey: customerKey,
    requiredScopes: ['widgets:read'],
  });
  if (!result.ok) {
    if (result.error.code === 'ACCESS_DENIED') {
      return Response.json({ error: 'Access denied' }, { status: 403 });
    }
    return Response.json({ error: 'Authorization unavailable' }, { status: 503 });
  }

  // Replace this with the application's project-scoped read.
  return Response.json({ projectId: result.data.projectId, widgets: [] });
}
```

Any server with an HTTP client can use the same contract. For example, a Python application that already uses `requests` can validate an incoming key without a Relay SDK.

```python
import os
import requests

def may_read_widgets(customer_key):
    try:
        response = requests.post(
            os.environ["RELAY_ORIGIN"].rstrip("/") + "/api/v1/validate",
            headers={"Authorization": "Bearer " + os.environ["RELAY_SERVICE_TOKEN"]},
            json={"apiKey": customer_key, "requiredScopes": ["widgets:read"]},
            timeout=5,
            allow_redirects=False,
        )
        if response.status_code != 200:
            return False
        result = response.json()
        return isinstance(result, dict) and result.get("ok") is True
    except (requests.RequestException, ValueError):
        return False
```

Keep service tokens on the server and keep authorization headers and request bodies out of application and proxy logs. Choose required scopes from the operation being performed.

## Customer key rotation and validation limits

**Rotate Key** is available on an owned, active key's detail page. It replaces the secret immediately and displays the replacement once. The key ID, usage history, scopes, expiration, and rate setting stay attached to the key. Existing keys keep working until they are rotated, revoked, or expire. For a staged customer rollout, issue a second key with the same permissions, switch clients, then revoke the old key.

The validator queries current state on each request. Revocation and rotation apply to validations that read the database after the change. Requests already authorized can finish. Successful validations refresh last-used at most once per minute per key.

Standalone validation does not record usage events or enforce stored request-rate limits. Use the [gateway](gateway.md) to forward requests with quota enforcement and usage collection.

## Upgrade the database

For a fresh database, use `pnpm db:push` as in the README. For an existing Phase 1 database, apply the [additive SQL patch](../prisma/patches/002-validation-services.sql) once with the deployment database selected in `DATABASE_URL`, then deploy Phase 2.

```sh
pnpm exec prisma db execute --schema prisma/schema.prisma --file prisma/patches/002-validation-services.sql
pnpm db:generate
```

The patch creates one table, its indexes, and a project foreign key in a transaction. It does not rewrite existing rows. It has a five-second lock timeout and rolls back if it cannot finish. The Phase 1 application can continue to run with the new table present if the application needs to be rolled back.

## Run the PostgreSQL regression suite

Initialize a dedicated test database or schema with `DATABASE_URL=<test-url> pnpm db:push`. Run `RELAY_INTEGRATION_DATABASE_URL=<test-url> pnpm test`. The suite creates and cleans up its own fixture users and projects. CI runs the suite against an isolated PostgreSQL service.
