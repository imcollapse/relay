import { z } from 'zod';

export const ranges = ['24h', '7d', '30d'] as const;
export const rangeSchema = z.enum(ranges);
export type AnalyticsRange = z.infer<typeof rangeSchema>;

const hour = 3_600_000;
const hours = { '24h': 24, '7d': 168, '30d': 720 };

export function analyticsWindow(value: AnalyticsRange, now = new Date()) {
  const range = rangeSchema.parse(value);
  const end = new Date((Math.floor(now.getTime() / hour) + 1) * hour);
  return { end, start: new Date(end.getTime() - hours[range] * hour), bucket: range === '24h' ? 'hour' : 'day' };
}

export function requestedAnalyticsRange(value: unknown): AnalyticsRange {
  const result = rangeSchema.safeParse(value);
  return result.success ? result.data : '24h';
}

export function requestedPage(value: unknown) {
  if (typeof value !== 'string' || !/^\d{1,3}$/.test(value)) return 1;
  const page = Number(value);
  return page >= 1 && page <= 100 ? page : 1;
}
