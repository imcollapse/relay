import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { prisma } from './db';

export interface QuotaDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
  eventId: string | null;
}

export async function consumeGatewayQuota(
  apiKeyId: string, limit: number, observation: { route: string; method: string },
  database: Pick<PrismaClient, '$queryRaw'> = prisma,
): Promise<QuotaDecision> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 2_147_483_647) {
    throw new Error('Invalid key quota');
  }

  const eventId = randomUUID();
  const [result] = await database.$queryRaw<Array<{ count: number | null; resetSeconds: number }>>`
    WITH tick AS (
      SELECT statement_timestamp() AT TIME ZONE 'UTC' AS instant
    ), period AS (
      SELECT instant, date_trunc('hour', instant) AS start FROM tick
    ), admitted AS (
      INSERT INTO "GatewayQuota" ("apiKeyId", "windowStart", "count")
      SELECT ${apiKeyId}, start, 1 FROM period
      ON CONFLICT ("apiKeyId") DO UPDATE SET
        "windowStart" = EXCLUDED."windowStart",
        "count" = CASE WHEN "GatewayQuota"."windowStart" < EXCLUDED."windowStart"
                       THEN 1 ELSE "GatewayQuota"."count" + 1 END
      WHERE "GatewayQuota"."windowStart" < EXCLUDED."windowStart"
         OR ("GatewayQuota"."windowStart" = EXCLUDED."windowStart" AND "GatewayQuota"."count" < ${limit})
      RETURNING "count"
    ), recorded AS (
      INSERT INTO "UsageLog" ("id", "apiKeyId", "endpoint", "method", "gateway", "status", "createdAt")
      SELECT ${eventId}, ${apiKeyId}, ${observation.route}, ${observation.method}, true, 0, period.instant
      FROM period CROSS JOIN admitted
    ), rejected AS (
      INSERT INTO "GatewayRejection" ("apiKeyId", "windowStart", "route", "method", "count")
      SELECT ${apiKeyId}, start, ${observation.route}, ${observation.method}, 1
      FROM period WHERE NOT EXISTS (SELECT 1 FROM admitted)
      ON CONFLICT ("apiKeyId", "windowStart", "route", "method") DO UPDATE
        SET "count" = "GatewayRejection"."count" + 1
    )
    SELECT admitted."count",
           greatest(1, ceil(extract(epoch FROM (period.start + interval '1 hour' - period.instant))))::integer
             AS "resetSeconds"
    FROM period LEFT JOIN admitted ON true
  `;
  if (!result) throw new Error('Quota unavailable');
  return {
    allowed: result.count !== null,
    eventId: result.count === null ? null : eventId,
    limit,
    remaining: result.count === null ? 0 : limit - result.count,
    resetSeconds: result.resetSeconds,
  };
}
