# Gateway analytics and monitoring

The dashboard, project pages, and key usage pages read analytics from PostgreSQL.
They use the current authenticated owner in every query. The range picker supports
24 hours, 7 days, and 30 days. It selects a half-open interval ending at the next
UTC hour boundary, so the current hour is partial and the whole oldest included
hour is available for the rejection rollups. The 24-hour view groups by UTC hour.
Longer ranges group by UTC calendar day and can have partial first and last days.
The time series displays recorded buckets. Breakdowns show all observed methods
and the ten busiest projects, keys, and project-qualified route names by recorded
admissions plus rejections.

## Reading the numbers

- **Admitted** counts observed gateway decisions that passed key validation,
  scope checks, and quota. A request can be admitted and then fail at the gateway
  or upstream.
- **Completed** counts admissions with a recorded final HTTP response. Success is
  HTTP 200–399 and error is HTTP 400 or greater. The rates use completed requests
  as their denominator. Average and p50/p95/p99 latency use completed requests
  only. Percentiles are exact and interpolated by PostgreSQL. Empty rates and
  latencies have no value.
- **Rate limited** counts Relay quota denials from separate hourly counters.
  Upstream responses carrying HTTP 429 are completed HTTP errors. Missing and
  unauthorized keys, unmatched routes, and quota infrastructure failures are
  outside the project-attributable telemetry.
- **Incomplete** counts durable admissions that have no recorded completion.
  A request may still be in flight, have been interrupted, or have finished while
  completion storage was unavailable. Admission and counter updates commit
  together before forwarding. A database failure there fails closed. Missing
  telemetry from an unavailable admission database cannot be quantified.
- **Upstream failures** count DNS/transport failures, unsafe destinations or
  redirects, disallowed upstream payloads or encodings, and upstream HTTP 5xx.
  Timeouts while waiting on DNS, TLS, or the upstream response are separate.
  Client upload timeouts and client aborts are excluded from these signals.
- Phase 3 completion rows remain visible, including their stored latency and
  status. They were best effort and lack failure classification, pending
  admissions, and rate-limit history. Simulated records remain separate from
  dashboard totals. In a rolling upgrade, old replicas keep emitting Phase 3
  rows until replaced.

Events store the existing key ID, configured route, HTTP method, response status,
latency, time, and a bounded outcome code. Rejections store only the hourly
counter dimensions. These records omit credential material, bodies, headers,
query strings, IP addresses, and upstream destinations. Deleting a key or project
removes its history under the existing cascade rules. This is operational
telemetry and has no independent audit-log durability guarantee.

## Health, readiness, and alerts

- `GET /api/health` is a liveness probe and returns 200 while the web process can
  serve requests.
- `GET /api/ready` returns 200 once PostgreSQL connectivity and the required
  gateway telemetry schema are available. Database errors, missing schema, or
  invalid gateway configuration return 503. Requests share an outstanding
  check, wait up to 1.5 seconds, and reuse a completed probe for two seconds.
  The response reports only coarse database and gateway states. A disabled
  gateway is acceptable for a dashboard-only deployment. A configured gateway
  state means the allowlist is valid. Readiness makes no calls to customer
  upstreams, so configured status does not attest to external DNS or TLS egress.
- Project owners configure independent thresholds for upstream failures, upstream
  timeouts, and Relay quota rejections. Each threshold is the count in the current
  UTC hour, with zero disabling the signal. PostgreSQL arbitrates evaluation
  across replicas up to once per project per minute. The project and signal can
  generate at most one alert per UTC hour, with a configurable cooldown also
  applying across hour boundaries. Project pages show paginated history. Alerts
  are evaluated on traffic and have no notification delivery or background
  polling. A threshold crossed after the last evaluation can remain unobserved
  if there is no further traffic in that window.

## Database rollout and cost

Apply the additive patch before deploying the new application. It adds a
nullable outcome field and creates three tables for hourly denials, alert
policies, and alert history. The patch runs in a transaction with a five-second
lock timeout. It preserves existing usage rows and builds its new indexes on
empty tables. The existing PostgreSQL service is sufficient.

```sh
pnpm exec prisma db execute --schema prisma/schema.prisma --file prisma/patches/004-observability.sql
pnpm db:generate
```

Gateway events retain the 30-day policy, now including incomplete admissions.
Rejection rollups and alert history also use 30-day retention. Traffic triggers
batched cleanup with bounded work per pass. On idle or high-volume installations,
schedule the equivalent bounded cleanup and monitor expired-row backlog as
described in the [gateway guide](gateway.md). Legacy simulated data is outside
gateway retention.

Each admission now adds an insert in the quota statement and a separate
completion update, with corresponding write-ahead log and index costs. A quota
denial increments a single row for its key, route, method, and UTC hour. Extremely
hot keys can contend on that row as well as on the existing quota row. Routine
application instances share database arbitration for alerts and throttle checks
locally. Storage grows with traffic within retention and with rejection
dimension cardinality, even though raw denied requests are not stored.

Analytics performs one parameterized query per report. It bounds the interval
and returned groups and uses existing `UsageLog` key and time indexes, as well as
the new rejection key/hour index. Exact percentiles must sort the completed
latencies in a selected report, so account-wide 30-day views are the first
candidate for preaggregation or a dedicated analytics store at higher traffic.
A local PostgreSQL 17 experiment used 240,000 usage rows, 10,000 rejection
rollups, 20 projects, and 100 keys. Median PostgreSQL execution times over five
warm runs were 298 ms for an account-wide 30-day report, 41 ms for one project
over seven days, and 1.9 ms for one key over 24 hours. A candidate composite
usage index improved the key report to 1.5 ms with little change for the broader
reports. The existing usage indexes avoid that additional write cost.

The fixture occupied about 292 bytes per usage row and 200 bytes per rejection
rollup including the shipped indexes, excluding write-ahead log, bloat, and
backups. The dataset was synthetic. Production row sizes and query times depend
on route cardinality, traffic skew, retention backlog, and database resources.
