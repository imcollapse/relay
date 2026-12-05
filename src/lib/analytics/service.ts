import { z } from 'zod';
import { prisma } from '../db';
import { analyticsWindow, rangeSchema } from './range';

const filter = z.strictObject({
  range: rangeSchema,
  project: z.string().min(1).max(128).regex(/^[a-z0-9-]+$/).optional(),
  key: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/).optional(),
});

type Row = {
  dimension: string; label: string; admitted: number; completed: number; successes: number;
  errors: number; legacyCompleted: number; rejected: number; upstreamFailures: number; timeouts: number;
  average: number | null; percentiles: number[] | null;
};

export async function getAnalytics(userId: string, input: z.input<typeof filter>, now = new Date()) {
  const { range, project, key } = filter.parse(input);
  const { start, end, bucket } = analyticsWindow(range, now);
  const rows = await prisma.$queryRaw<Row[]>`
    WITH owned_keys AS MATERIALIZED (
      SELECT k."id", k."name" AS key_name, p."name" AS project_name, p."slug"
      FROM "Project" p JOIN "ApiKey" k ON k."projectId" = p."id"
      WHERE p."userId" = ${userId} AND (${project ?? null}::text IS NULL OR p."slug" = ${project ?? null})
        AND (${key ?? null}::text IS NULL OR k."id" = ${key ?? null})
    ), traffic AS (
      SELECT k."slug", k.project_name, k."id", k.key_name, l."endpoint" AS route, l."method",
             date_trunc(${bucket}, l."createdAt") AS bucket,
             l."status", CASE WHEN l."status" >= 200 THEN l."latency" END AS latency,
             l."gatewayError", 1 AS admitted, 0::bigint AS rejected
      FROM owned_keys k JOIN "UsageLog" l ON l."apiKeyId" = k."id"
      WHERE l."gateway" AND l."createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC') AND l."createdAt" < (${end}::timestamptz AT TIME ZONE 'UTC')
      UNION ALL
      SELECT k."slug", k.project_name, k."id", k.key_name, r."route", r."method",
             date_trunc(${bucket}, r."windowStart"), NULL, NULL, NULL, 0, r."count"
      FROM owned_keys k JOIN "GatewayRejection" r ON r."apiKeyId" = k."id"
      WHERE r."windowStart" >= (${start}::timestamptz AT TIME ZONE 'UTC') AND r."windowStart" < (${end}::timestamptz AT TIME ZONE 'UTC')
    ), summary AS (
      SELECT 'total' AS dimension, '' AS label, coalesce(sum(admitted), 0)::float8 AS admitted,
             count(*) FILTER (WHERE status >= 200)::float8 AS completed,
             count(*) FILTER (WHERE status BETWEEN 200 AND 399)::float8 AS successes,
             count(*) FILTER (WHERE status >= 400)::float8 AS errors,
             count(*) FILTER (WHERE status >= 200 AND "gatewayError" IS NULL)::float8 AS "legacyCompleted",
             coalesce(sum(rejected), 0)::float8 AS rejected,
             count(*) FILTER (WHERE "gatewayError" IN
               ('UPSTREAM_FAILURE', 'UNSAFE_UPSTREAM', 'UPSTREAM_REDIRECT', 'RESPONSE_TOO_LARGE',
                'UPSTREAM_ENCODING', 'UPSTREAM_HTTP_ERROR'))::float8 AS "upstreamFailures",
             count(*) FILTER (WHERE "gatewayError" = 'UPSTREAM_TIMEOUT')::float8 AS timeouts,
             avg(latency)::float8 AS average,
             percentile_cont(ARRAY[0.5, 0.95, 0.99]) WITHIN GROUP (ORDER BY latency) AS percentiles
      FROM traffic
    ), breakdown AS (
      SELECT CASE
               WHEN grouping(bucket) = 0 THEN 'time' WHEN grouping(route) = 0 THEN 'route'
               WHEN grouping("slug") = 0 THEN 'project' WHEN grouping("id") = 0 THEN 'key' ELSE 'method'
             END AS dimension,
             coalesce(to_char(bucket, 'YYYY-MM-DD"T"HH24:MI"Z"'), route || ' (' || "slug" || ')',
                      project_name || ' (' || "slug" || ')', key_name || ' (' || "id" || ')', "method") AS label,
             sum(admitted)::float8 AS admitted,
             count(*) FILTER (WHERE status >= 200)::float8 AS completed,
             count(*) FILTER (WHERE status BETWEEN 200 AND 399)::float8 AS successes,
             count(*) FILTER (WHERE status >= 400)::float8 AS errors,
             count(*) FILTER (WHERE status >= 200 AND "gatewayError" IS NULL)::float8 AS "legacyCompleted",
             sum(rejected)::float8 AS rejected,
             count(*) FILTER (WHERE "gatewayError" IN
               ('UPSTREAM_FAILURE', 'UNSAFE_UPSTREAM', 'UPSTREAM_REDIRECT', 'RESPONSE_TOO_LARGE',
                'UPSTREAM_ENCODING', 'UPSTREAM_HTTP_ERROR'))::float8 AS "upstreamFailures",
             count(*) FILTER (WHERE "gatewayError" = 'UPSTREAM_TIMEOUT')::float8 AS timeouts,
             avg(latency)::float8 AS average, NULL::float8[] AS percentiles
      FROM traffic
      GROUP BY GROUPING SETS ((bucket), ("slug", project_name), ("id", key_name), (route, "slug"), ("method"))
    ), ranked AS (
      SELECT *, row_number() OVER (PARTITION BY dimension ORDER BY admitted + rejected DESC, label) AS rank
      FROM breakdown
    )
    SELECT * FROM summary UNION ALL
    SELECT dimension, label, admitted, completed, successes, errors, "legacyCompleted", rejected,
           "upstreamFailures", timeouts, average, percentiles FROM ranked
    WHERE dimension IN ('time', 'method') OR rank <= 10
    ORDER BY dimension, label
  `;
  const total = rows.find(({ dimension }) => dimension === 'total');
  if (!total) throw new Error('Analytics unavailable');
  return {
    start, end, bucket, total, incomplete: total.admitted - total.completed,
    successRate: total.completed ? total.successes / total.completed : null,
    errorRate: total.completed ? total.errors / total.completed : null,
    breakdown: rows.filter(({ dimension }) => dimension !== 'total'),
  };
}
