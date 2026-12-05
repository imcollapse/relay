import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { prisma } from '@/lib/db';
import { getAnalytics } from '@/lib/analytics/service';
import { evaluateProjectAlerts, getProjectAlerts, saveOwnedAlertPolicy } from '@/lib/monitoring/alerts';
import { consumeGatewayQuota } from '@/lib/rate-limiter';
import { completeGatewayUsage } from '@/lib/gateway/usage';
import { GET as ready } from '@/app/api/ready/route';

vi.mock('@/lib/db', async () => {
  const { PrismaClient } = await import('@prisma/client');
  const url = process.env.RELAY_INTEGRATION_DATABASE_URL;
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : new PrismaClient() };
});

describe.skipIf(!process.env.RELAY_INTEGRATION_DATABASE_URL)('tenant analytics and alerts on PostgreSQL', () => {
  const ids: string[] = [];
  const utcDay = Math.floor(Date.now() / 86_400_000) * 86_400_000 - 2 * 86_400_000;
  const now = instant(21, '18:30');
  let owner: Awaited<ReturnType<typeof fixture>>;
  let other: Awaited<ReturnType<typeof fixture>>;
  let sameOwner: Awaited<ReturnType<typeof fixture>>;

  // Fixtures use a date within the live retention period so concurrent suites can prune safely.
  async function fixture(userId?: string) {
    if (!userId) {
      const user = await prisma.user.create({ data: {} });
      userId = user.id;
      ids.push(userId);
    }
    const project = await prisma.project.create({ data: { name: 'Fixture', slug: randomUUID(), userId } });
    const key = await prisma.apiKey.create({
      data: { name: 'Fixture', projectId: project.id, hash: randomUUID(), prefix: 'fixture' },
    });
    return { userId, project, key };
  }

  function instant(day: number, time: string) {
    const [hour, minute] = time.split(':').map(Number);
    return new Date(utcDay + (day - 21) * 86_400_000 + hour * 3_600_000 + minute * 60_000);
  }

  beforeAll(async () => {
    owner = await fixture();
    other = await fixture();
    sameOwner = await fixture(owner.userId);
    await prisma.usageLog.createMany({
      data: [
        ...[
          [20, '19:00', 200, 10], [21, '01:01', 304, 20], [21, '17:03', 400, 30], [21, '18:10', 504, 40],
          [21, '18:11', 0, 0], [20, '18:59', 200, 150], [21, '19:00', 200, 150],
        ].map(([day, time, status, latency]) => ({
          apiKeyId: owner.key.id, gateway: true, createdAt: instant(Number(day), String(time)),
          endpoint: 'gateway/widgets', method: status === 400 ? 'POST' : 'GET',
          status: Number(status), latency: Number(latency), gatewayError: status === 504 ? 'UPSTREAM_TIMEOUT' : null,
        })),
        { apiKeyId: owner.key.id, endpoint: 'simulated', createdAt: instant(21, '16:00') },
        { apiKeyId: sameOwner.key.id, endpoint: 'gateway/other-key', gateway: true, createdAt: instant(21, '16:00') },
        { apiKeyId: other.key.id, endpoint: 'gateway/foreign', gateway: true, createdAt: instant(21, '16:00') },
      ],
    });
    await prisma.gatewayRejection.create({
      data: { apiKeyId: owner.key.id, route: 'gateway/widgets', method: 'GET', windowStart: instant(21, '18:00'), count: 2 },
    });
  });

  afterAll(async () => {
    if (ids.length) await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it('calculates exact metrics, separates rejections and pending work, and honors half-open boundaries', async () => {
    const result = await getAnalytics(owner.userId, { range: '24h', project: owner.project.slug }, now);
    expect(result.total).toMatchObject({
      admitted: 5, completed: 4, successes: 2, errors: 2, rejected: 2, timeouts: 1, average: 25,
      upstreamFailures: 0, legacyCompleted: 3,
    });
    expect(result.total.percentiles?.[0]).toBe(25);
    expect(result.total.percentiles?.[1]).toBeCloseTo(38.5);
    expect(result.total.percentiles?.[2]).toBeCloseTo(39.7);
    expect(result.incomplete).toBe(1);
    expect(result.successRate).toBe(0.5);
    expect(result.errorRate).toBe(0.5);
    expect(result.breakdown).toEqual(expect.arrayContaining([
      expect.objectContaining({ dimension: 'time', label: instant(20, '19:00').toISOString().slice(0, 16) + 'Z', admitted: 1 }),
      expect.objectContaining({ dimension: 'time', label: instant(21, '18:00').toISOString().slice(0, 16) + 'Z', admitted: 2, rejected: 2 }),
      expect.objectContaining({ dimension: 'project', admitted: 5 }),
      expect.objectContaining({ dimension: 'key', admitted: 5 }),
      expect.objectContaining({ dimension: 'route', label: `gateway/widgets (${owner.project.slug})`, admitted: 5 }),
      expect.objectContaining({ dimension: 'method', label: 'POST', admitted: 1 }),
    ]));
    for (const range of ['7d', '30d'] as const) {
      const daily = await getAnalytics(owner.userId, { range, key: owner.key.id }, now);
      expect(daily.bucket).toBe('day');
      expect(daily.total.admitted).toBe(6);
      expect(daily.breakdown).toEqual(expect.arrayContaining([
        expect.objectContaining({ dimension: 'time', label: instant(20, '00:00').toISOString().slice(0, 16) + 'Z', admitted: 2 }),
      ]));
    }
  });

  it('uses the session owner in every analytics dimension and returns honest empty results', async () => {
    const all = await getAnalytics(owner.userId, { range: '24h' }, now);
    expect(all.total.admitted).toBe(6);
    expect(all.breakdown.some(({ label }) => label.includes('gateway/foreign'))).toBe(false);
    for (const filter of [
      { key: other.key.id }, { project: other.project.slug },
      { project: owner.project.slug, key: sameOwner.key.id },
    ]) {
      const result = await getAnalytics(owner.userId, { range: '24h', ...filter }, now);
      expect(result.total).toMatchObject({ admitted: 0, completed: 0, rejected: 0, average: null, percentiles: null });
      expect(result.successRate).toBeNull();
      expect(result.errorRate).toBeNull();
      expect(result.breakdown).toEqual([]);
    }
  });

  it('records pending admissions and rejected attempts atomically and completes a row once', async () => {
    const observation = { route: 'gateway/atomic', method: 'GET' };
    await expect(consumeGatewayQuota(owner.key.id, 1, observation)).resolves.toMatchObject({ allowed: true });
    const denied = await consumeGatewayQuota(owner.key.id, 1, observation);
    expect(denied).toMatchObject({ allowed: false, eventId: null });

    const event = await prisma.usageLog.findFirstOrThrow({
      where: { apiKeyId: owner.key.id, endpoint: observation.route },
    });
    expect(event.status).toBe(0);
    await completeGatewayUsage(event.id, { status: 502, latency: 25, gatewayError: 'UPSTREAM_FAILURE' });
    await completeGatewayUsage(event.id, { status: 200, latency: 0, gatewayError: null });
    await expect(prisma.usageLog.findUnique({ where: { id: event.id } })).resolves.toMatchObject({
      status: 502, latency: 25, gatewayError: 'UPSTREAM_FAILURE',
    });
    const rejected = await prisma.gatewayRejection.findFirstOrThrow({
      where: { apiKeyId: owner.key.id, route: observation.route },
    });
    expect(rejected.count).toBe(BigInt(1));
  });

  it('deduplicates concurrent alerts per hour, respects cooldown and scopes alert settings and history', async () => {
    await expect(saveOwnedAlertPolicy(other.userId, owner.project.id, {
      upstreamFailures: 1, timeouts: 1, rateLimited: 1, cooldownMinutes: 60,
    })).rejects.toMatchObject({ code: 'P2025' });
    await saveOwnedAlertPolicy(owner.userId, owner.project.id, {
      upstreamFailures: 1, timeouts: 1, rateLimited: 1, cooldownMinutes: 20,
    });

    const route = 'gateway/alert-fixture';
    await prisma.usageLog.create({
      data: {
        apiKeyId: owner.key.id, gateway: true, endpoint: route, status: 502, gatewayError: 'UPSTREAM_FAILURE',
        createdAt: instant(21, '18:45'),
      },
    });
    for (const hour of ['18:00', '19:00', '20:00']) {
      await prisma.gatewayRejection.create({
        data: { apiKeyId: owner.key.id, route, method: 'GET', windowStart: instant(21, hour), count: 5 },
      });
    }
    await Promise.all([1, 2, 3, 4].map(() => evaluateProjectAlerts(owner.project.id, instant(21, '18:55'))));
    await evaluateProjectAlerts(owner.project.id, instant(21, '18:59'));
    await evaluateProjectAlerts(owner.project.id, instant(21, '19:05'));
    await evaluateProjectAlerts(owner.project.id, instant(21, '20:00'));

    const result = await getProjectAlerts(owner.userId, owner.project.slug);
    expect(result?.alerts).toMatchObject([
      { kind: 'rateLimited', observed: '5', threshold: 1, createdAt: instant(21, '20:00') },
      { kind: 'rateLimited', observed: '7', threshold: 1, createdAt: instant(21, '18:55') },
      { kind: 'timeouts', observed: '1', threshold: 1, createdAt: instant(21, '18:55') },
      { kind: 'upstreamFailures', observed: '1', threshold: 1, createdAt: instant(21, '18:55') },
    ]);
    await expect(getProjectAlerts(other.userId, owner.project.slug)).resolves.toBeNull();
    await expect(getProjectAlerts(owner.userId, owner.project.slug, 101)).rejects.toThrow();
  });

  it('checks readiness against the migrated schema', async () => {
    const response = await ready();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ status: 'ready', database: 'ready', gateway: 'disabled' });
  });
});
