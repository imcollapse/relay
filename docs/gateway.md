# Relay API gateway

Set `RELAY_GATEWAY_ALLOWED_HOSTS` on each Relay instance to a JSON object keyed
by project slug, such as `{"example-proj":["api.example.com"]}`. A project can
use only its exact approved HTTPS hostnames. Use dedicated upstream hosts and
keep the allowlist under deployment-operator control. An empty allowlist
disables forwarding. The Node.js
runtime requires outbound direct TCP with TLS on port 443 and DNS resolution.
An environment that only permits proxy-mediated outbound connections cannot run
the current forwarding transport. Relay returns an upstream failure and never
retries through an unpinned connection.

In the dashboard, project owners can create, edit, and remove **Gateway Routes**.
Each route maps a single method and name to a fixed HTTPS URL. For example, a POST
route named `widgets` in project `example-proj` might map to
`https://api.example.com/v2/widgets` and require `widgets:write`. Choose method,
scopes, timeout, request byte cap, and response byte cap per route. Configure a
separate route for each method needed at the same name.

```sh
curl --request POST "$RELAY_ORIGIN/api/v1/gateway/example-proj/widgets?locale=en" \
  --header "Authorization: Bearer $RELAY_CUSTOMER_KEY" \
  --header 'Content-Type: application/json' \
  --data '{"name":"Example"}'
```

The gateway accepts customer keys in the Bearer header. Validation service
tokens retain their behavior at `/api/v1/validate`. GET, HEAD, POST, PUT, PATCH,
DELETE, and OPTIONS are available through explicit mappings. Relay forwards the
query string, a bounded body, and a small set of content negotiation,
conditional request, and range headers. It buffers request and response bodies
with independent byte limits. Defaults are 256 KiB, 1 MiB, and five seconds.
Configurable maxima are 4 MiB, 8 MiB, and 15 seconds. The timeout covers body
read, DNS, connection, and upstream response, after database admission.
Compressed uploads, compressed upstream responses, streaming, WebSockets, and
CONNECT are outside this version.

## Authorization and transport

The gateway resolves the method and route under the named project, then reuses
Relay's existing SHA-256 verification, revocation, expiration, and scope
checks. Unregistered routes and unusable keys return the same denial. Relay
constructs the outbound URL from the saved mapping. Client paths cannot supply
or extend that destination. Saved URLs have no embedded credentials, query,
fragment, alternate port, or IP literal.

Relay resolves DNS for each forwarded request, rejects an answer set containing
a non-public address, and pins the connection to one validated address. No
second resolution, redirect following, address fallback, proxy-agent fallback,
or connection reuse is performed. TLS verification and SNI use the original
hostname. IPv4 private, loopback, shared, link-local, documentation, multicast,
reserved and metadata addresses are excluded. IPv6 must be global unicast and
outside excluded special ranges, including mapped, translated, and tunnel
ranges. Apply infrastructure egress policy as an additional control where
available.

Authorization, cookies, API key headers, forwarded identity, and hop-by-hop
headers are not passed upstream. Relay rejects detectable copies of the
presented key in query or body data. Clients should keep secrets out of query
parameters and bodies. Relay accepts API data from the upstream without sharing
cookies, auth challenges or CORS policy. Upstream documents receive a sandboxed
content policy and all gateway responses are marked no-store.

## Quota semantics

The existing per-key limit is the number of admitted gateway requests per UTC
clock hour. Every authenticated and scoped request that passes quota consumes
one unit, including subsequent upstream failures and body rejection. At the
boundary, a new fixed window starts. Clients can see a burst across adjacent
windows. Counter storage uses one row per key and rotates with volume
independent of past windows. Key rotation preserves the quota because the key
ID is unchanged.

An atomic PostgreSQL upsert gates each request. The statement uses the database
clock, checks the current count in the same write, and prevents a delayed
request from resetting a later window. All instances must share the same
writable PostgreSQL primary. `RateLimit-Limit`, `RateLimit-Remaining` and
`RateLimit-Reset` describe the admitted or rejected decision. Reset and
`Retry-After` are relative seconds. A 429 does not contact the upstream.
PostgreSQL errors return 503 before forwarding. There is no local fallback.

Redis-compatible servers can do atomic fixed-window or sliding-window counters
with a script and TTL, reducing writes and contention on PostgreSQL. That
requires separately operating and monitoring a service with consistent
failover semantics. PostgreSQL reuses Relay's current datastore and requires no
new hosting. Its trade-offs are one additional database operation per admitted
attempt, write amplification, and row-lock contention on hot keys.

## Errors and usage

Errors generated by Relay have the shape
`{"ok":false,"error":{"code":"RATE_LIMITED"}}`. An upstream API's ordinary
response status and body pass through with filtered headers.

| HTTP | Relay codes |
| --- | --- |
| 400 | `INVALID_REQUEST` |
| 401 | `KEY_REQUIRED` |
| 403 | `ACCESS_DENIED` |
| 413 | `PAYLOAD_TOO_LARGE` |
| 415 | `UNSUPPORTED_ENCODING` |
| 429 | `RATE_LIMITED` |
| 502 | `UNSAFE_UPSTREAM`, `UPSTREAM_REDIRECT`, `RESPONSE_TOO_LARGE`, `UPSTREAM_ENCODING`, `UPSTREAM_FAILURE` |
| 503 | `GATEWAY_UNAVAILABLE` |
| 504 | `UPSTREAM_TIMEOUT` |

Relay records one best-effort event per quota-admitted attempt, with key ID,
configured route name, method, outgoing status, latency, and timestamp. It does
not log headers, bodies, queries, client IPs, or upstream destinations. Denied
authorization and quota requests do not create event rows. A usage-storage
failure emits a generic server log and does not repeat an upstream request.

Gateway events expire after 30 days. Relay opportunistically deletes up to
5,000 expired rows at a time under traffic, with a one-minute per-process
interval and faster retries when a batch fills. Only marked gateway events are
eligible. On idle or high-volume deployments, schedule the following SQL
periodically and monitor expired-row backlog. Repeat a full batch until caught
up, and use PostgreSQL autovacuum to reclaim space.

```sql
WITH expired AS (
  SELECT "id" FROM "UsageLog"
  WHERE "gateway" = true AND "createdAt" <
    (statement_timestamp() AT TIME ZONE 'UTC') - interval '30 days'
  ORDER BY "createdAt"
  LIMIT 5000 FOR UPDATE SKIP LOCKED
)
DELETE FROM "UsageLog" USING expired WHERE "UsageLog"."id" = expired."id";
```

## Rollout

Apply the [Phase 3 SQL patch](../prisma/patches/003-gateway.sql) once to a Phase 2
database before deploying, then generate Prisma Client. Fresh databases can
use `pnpm db:push`. The patch creates the route and counter tables, adds a
constant-default event marker, and indexes event retention. It is transactional
with a five-second lock timeout. The index build scans existing usage rows and
can hold a write lock, so schedule the patch accordingly for large tables.
Phase 2 can continue running against the patched schema.

```sh
pnpm exec prisma db execute --schema prisma/schema.prisma --file prisma/patches/003-gateway.sql
pnpm db:generate
```

Set `RELAY_INTEGRATION_DATABASE_URL` to a dedicated migrated PostgreSQL test
schema to include the database-backed tests. The gateway suite creates a local
TLS fixture using OpenSSL and uses independent database connection pools.
