import { prisma } from '../db';
import { logger } from '../logger';

let nextPrune = 0;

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

export async function recordGatewayUsage(event: {
  apiKeyId: string; endpoint: string; method: string; status: number; latency: number;
}) {
  try {
    await prisma.usageLog.create({ data: { ...event, gateway: true }, select: { id: true } });
    const now = Date.now();
    if (now >= nextPrune) {
      nextPrune = now + 60_000;
      const pruned = await pruneGatewayUsage();
      if (pruned === 5000) nextPrune = now + 5_000;
    }
  } catch {
    logger.error('Gateway usage storage failed');
  }
}
