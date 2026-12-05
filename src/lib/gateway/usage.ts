import { prisma } from '../db';
import { evaluateProjectAlerts } from '../monitoring/alerts';
import { logger } from '../logger';

let nextPrune = 0;
const nextAlertCheck = new Map<string, number>();

export async function pruneGatewayUsage() {
  return prisma.$executeRaw`
    WITH expired AS (
      SELECT "id" FROM "UsageLog"
      WHERE "gateway" = true AND "createdAt" < (statement_timestamp() AT TIME ZONE 'UTC') - interval '30 days'
      ORDER BY "createdAt"
      LIMIT 5000 FOR UPDATE SKIP LOCKED
    )
    DELETE FROM "UsageLog" USING expired WHERE "UsageLog"."id" = expired."id"
  `;
}

export async function completeGatewayUsage(eventId: string, result: {
  status: number; latency: number; gatewayError: string | null;
}) {
  try {
    await prisma.usageLog.updateMany({
      where: { id: eventId, gateway: true, status: 0 },
      data: { ...result, gatewayError: result.gatewayError ?? 'NONE' },
    });
  } catch {
    logger.error('Gateway completion telemetry unavailable');
  }
}

export async function maintainGatewayTelemetry(projectId: string) {
  const now = Date.now();
  if ((nextAlertCheck.get(projectId) ?? 0) <= now) {
    // This is an optimization only. The shared PostgreSQL policy row decides who evaluates.
    nextAlertCheck.delete(projectId);
    if (nextAlertCheck.size >= 1000) {
      const oldest = nextAlertCheck.keys().next().value;
      if (oldest !== undefined) nextAlertCheck.delete(oldest);
    }
    nextAlertCheck.set(projectId, now + 15_000);
    try {
      await evaluateProjectAlerts(projectId);
    } catch {
      logger.error('Gateway alert evaluation unavailable');
    }
  }

  if (now < nextPrune) return;
  nextPrune = now + 60_000;
  try {
    const [usage, rejections, alerts] = await Promise.all([
      pruneGatewayUsage(),
      prisma.$executeRaw`
        WITH expired AS (
          SELECT "apiKeyId", "windowStart", "route", "method" FROM "GatewayRejection"
          WHERE "windowStart" < (statement_timestamp() AT TIME ZONE 'UTC') - interval '30 days'
          ORDER BY "windowStart" LIMIT 5000 FOR UPDATE SKIP LOCKED
        )
        DELETE FROM "GatewayRejection" r USING expired e
        WHERE (r."apiKeyId", r."windowStart", r."route", r."method") =
              (e."apiKeyId", e."windowStart", e."route", e."method")
      `,
      prisma.$executeRaw`
        WITH expired AS (
          SELECT "projectId", "kind", "windowStart" FROM "GatewayAlert"
          WHERE "createdAt" < (statement_timestamp() AT TIME ZONE 'UTC') - interval '30 days'
          ORDER BY "createdAt" LIMIT 5000 FOR UPDATE SKIP LOCKED
        )
        DELETE FROM "GatewayAlert" a USING expired e
        WHERE (a."projectId", a."kind", a."windowStart") = (e."projectId", e."kind", e."windowStart")
      `,
    ]);
    if ([usage, rejections, alerts].includes(5000)) nextPrune = now + 5_000;
  } catch {
    logger.error('Gateway telemetry retention unavailable');
  }
}
