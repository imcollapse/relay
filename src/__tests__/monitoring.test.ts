import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReadiness } from '@/lib/monitoring/readiness';
import { analyticsWindow, requestedAnalyticsRange, requestedPage } from '@/lib/analytics/range';

afterEach(() => vi.unstubAllEnvs());

describe('monitoring and analytics input', () => {
  it('keeps UTC boundaries stable across local date offsets', () => {
    const now = new Date('2026-12-05T00:33:00+05:30');
    expect(analyticsWindow('24h', now)).toEqual({
      start: new Date('2026-12-03T20:00:00Z'), end: new Date('2026-12-04T20:00:00Z'), bucket: 'hour',
    });
    for (const [range, days] of [['7d', 7], ['30d', 30]] as const) {
      const { start, end, bucket } = analyticsWindow(range, now);
      expect((+end - +start) / 86_400_000).toBe(days);
      expect(bucket).toBe('day');
    }
    expect(requestedAnalyticsRange(['24h'])).toBe('24h');
    expect(requestedAnalyticsRange('30d')).toBe('30d');
    expect(requestedPage('101')).toBe(1);
    expect(requestedPage('2')).toBe(2);
    expect(requestedPage('2.5')).toBe(1);
  });

  it('reports database failure without exposing the underlying error', async () => {
    const ready = createReadiness(async () => { throw new Error('private database address'); });
    await expect(ready()).resolves.toEqual({ ready: false, databaseReady: false, gateway: 'unavailable' });
  });

  it('bounds stalled checks and shares the outstanding probe', async () => {
    const probe = vi.fn(() => new Promise<boolean>(() => {}));
    const ready = createReadiness(probe, 5);
    const results = await Promise.all([ready(), ready(), ready()]);
    expect(results).toEqual(Array(3).fill({ ready: false, databaseReady: false, gateway: 'unavailable' }));
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('separates readiness from whether gateway egress is configured', async () => {
    const ready = createReadiness(async () => true);
    vi.stubEnv('RELAY_GATEWAY_ALLOWED_HOSTS', '{}');
    await expect(ready()).resolves.toEqual({ ready: true, databaseReady: true, gateway: 'disabled' });
    vi.stubEnv('RELAY_GATEWAY_ALLOWED_HOSTS', '{"project":["api.example.com"]}');
    await expect(ready()).resolves.toEqual({ ready: true, databaseReady: true, gateway: 'configured' });
    vi.stubEnv('RELAY_GATEWAY_ALLOWED_HOSTS', '{"project":"broken"}');
    await expect(ready()).resolves.toEqual({ ready: false, databaseReady: true, gateway: 'unavailable' });
  });
});
