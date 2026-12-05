import { z } from 'zod';
import { prisma } from '../db';

export const alertPolicySchema = z.strictObject({
  upstreamFailures: z.number().int().min(0).max(1_000_000),
  timeouts: z.number().int().min(0).max(1_000_000),
  rateLimited: z.number().int().min(0).max(1_000_000),
  cooldownMinutes: z.number().int().min(1).max(1440),
});

export type AlertPolicyInput = z.input<typeof alertPolicySchema>;

export async function getProjectAlerts(userId: string, projectSlug: string, page = 1) {
  const slug = z.string().min(1).max(128).regex(/^[a-z0-9-]+$/).parse(projectSlug);
  const offset = (z.number().int().min(1).max(100).parse(page) - 1) * 20;
  const project = await prisma.project.findUnique({
    where: { slug, userId },
    select: {
      alertPolicy: { select: { upstreamFailures: true, timeouts: true, rateLimited: true, cooldownMinutes: true } },
      alerts: {
        skip: offset, take: 21, orderBy: [{ createdAt: 'desc' }, { kind: 'asc' }, { windowStart: 'desc' }],
        select: { kind: true, observed: true, threshold: true, createdAt: true },
      },
    },
  });
  if (!project) return null;

  return {
    policy: project.alertPolicy ?? { upstreamFailures: 0, timeouts: 0, rateLimited: 0, cooldownMinutes: 60 },
    alerts: project.alerts.slice(0, 20).map((item) => ({ ...item, observed: item.observed.toString() })),
    hasNext: page < 100 && project.alerts.length > 20,
  };
}

export async function saveOwnedAlertPolicy(userId: string, projectId: string, input: AlertPolicyInput) {
  const settings = alertPolicySchema.parse(input);
  await prisma.project.update({
    where: { id: projectId, userId },
    data: { alertPolicy: { upsert: { create: settings, update: settings } } },
    select: { id: true },
  });
}

/** Called only for requests attributed to an authenticated project. PostgreSQL arbitrates across replicas. */
export async function evaluateProjectAlerts(projectId: string, now?: Date) {
  return prisma.$executeRaw`
    WITH moment AS (
      SELECT coalesce(${now ?? null}::timestamptz AT TIME ZONE 'UTC', statement_timestamp() AT TIME ZONE 'UTC') AS instant
    ), tick AS (
      SELECT instant, date_trunc('hour', instant) AS hour FROM moment
    ), claimed AS (
      UPDATE "AlertPolicy" a SET "evaluatedAt" = tick.instant
      FROM tick WHERE a."projectId" = ${projectId}
        AND greatest(a."upstreamFailures", a."timeouts", a."rateLimited") > 0
        AND (a."evaluatedAt" IS NULL OR a."evaluatedAt" <= tick.instant - interval '1 minute')
      RETURNING a.*, tick.instant, tick.hour
    ), observed AS (
      SELECT c.*, counts.failures, counts.timeouts AS timeout_count, rejections.rejected
      FROM claimed c
      CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE l."gatewayError" IN
                ('UPSTREAM_FAILURE', 'UNSAFE_UPSTREAM', 'UPSTREAM_REDIRECT', 'RESPONSE_TOO_LARGE',
                 'UPSTREAM_ENCODING', 'UPSTREAM_HTTP_ERROR')) AS failures,
               count(*) FILTER (WHERE l."gatewayError" = 'UPSTREAM_TIMEOUT') AS timeouts
        FROM "ApiKey" k JOIN "UsageLog" l ON l."apiKeyId" = k.id
        WHERE k."projectId" = c."projectId" AND l."gateway"
          AND l."createdAt" >= c.hour AND l."createdAt" < c.hour + interval '1 hour'
      ) counts
      CROSS JOIN LATERAL (
        SELECT coalesce(sum(r."count"), 0)::bigint AS rejected
        FROM "ApiKey" k JOIN "GatewayRejection" r ON r."apiKeyId" = k.id
        WHERE k."projectId" = c."projectId" AND r."windowStart" = c.hour
      ) rejections
    )
    INSERT INTO "GatewayAlert" ("projectId", "kind", "windowStart", "observed", "threshold", "createdAt")
    SELECT o."projectId", signal.kind, o.hour, signal.observed, signal.threshold, o.instant
    FROM observed o CROSS JOIN LATERAL (VALUES
      ('upstreamFailures', o.failures, o."upstreamFailures"),
      ('timeouts', o.timeout_count, o."timeouts"),
      ('rateLimited', o.rejected, o."rateLimited")
    ) signal(kind, observed, threshold)
    WHERE signal.threshold > 0 AND signal.observed >= signal.threshold AND NOT EXISTS (
      SELECT 1 FROM "GatewayAlert" a WHERE a."projectId" = o."projectId" AND a.kind = signal.kind
        AND a."createdAt" > o.instant - make_interval(mins => o."cooldownMinutes")
    )
    ON CONFLICT ("projectId", "kind", "windowStart") DO NOTHING
  `;
}
