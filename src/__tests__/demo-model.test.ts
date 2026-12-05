import { describe, expect, it } from 'vitest';
import { demoDecision, quota, sampleTraffic } from '@/components/marketing/demo-model';

describe('local marketing simulations', () => {
  it('keeps unauthorized attempts out of the quota and returns a 429 when it is exhausted', () => {
    const rejected = demoDecision(0, false);
    expect(rejected).toEqual({ status: 403, reached: 2, accepted: 0 });
    const decision = demoDecision(quota - 1, true);
    expect(decision).toEqual({ status: 200, reached: 4, accepted: quota });
    expect(demoDecision(decision.accepted, true)).toEqual({ status: 429, reached: 3, accepted: quota });
  });

  it('produces deterministic traffic for each project and date range', () => {
    expect(sampleTraffic(0, '24h')).toEqual(sampleTraffic(0, '24h'));
    expect(sampleTraffic(0, '24h')).toHaveLength(12);
    expect(sampleTraffic(0, '24h')).not.toEqual(sampleTraffic(1, '24h'));
    expect(sampleTraffic(0, '24h')).not.toEqual(sampleTraffic(0, '7d'));
  });
});
