export const demoProjects = [
  { id: 'atlas', name: 'Atlas API', route: 'widgets', key: 'Production reader', method: 'GET' },
  { id: 'stream', name: 'Event Stream', route: 'events', key: 'Event collector', method: 'POST' },
] as const;

export const demoRanges = ['24h', '7d', '30d'] as const;
export type DemoRange = typeof demoRanges[number];

export function sampleTraffic(project: number, range: DemoRange) {
  const offset = demoRanges.indexOf(range);
  const multiplier = [1, 4, 13][offset];
  return Array.from({ length: 12 }, (_, i) => ({
    label: range === '24h' ? `${String(i * 2).padStart(2, '0')}:00`
      : range === '7d' ? `Day ${1 + Math.floor(i * 6 / 11)} · ${i % 2 ? 'PM' : 'AM'}`
        : `Day ${1 + Math.round(i * 29 / 11)}`,
    volume: (25 + ((i * i * 3 + i * 19 + project * 27 + offset * 11) % 65) + i * 5) * multiplier,
    latency: 35 + ((i * 13 + i * i + project * 7 + offset * 17) % 110),
  }));
}

export const quota = 3;

export function demoDecision(accepted: number, authenticated: boolean) {
  if (!authenticated) return { status: 403, reached: 2, accepted };
  if (accepted >= quota) return { status: 429, reached: 3, accepted };
  return { status: 200, reached: 4, accepted: accepted + 1 };
}
