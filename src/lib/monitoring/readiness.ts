import { prisma } from '../db';
import { upstreamUrl } from '../gateway/destination';

async function checkDatabase() {
  const [row] = await prisma.$queryRaw<{ ready: boolean }[]>`
    SELECT to_regclass('"GatewayRoute"') IS NOT NULL
       AND to_regclass('"GatewayQuota"') IS NOT NULL
       AND to_regclass('"GatewayRejection"') IS NOT NULL
       AND to_regclass('"AlertPolicy"') IS NOT NULL
       AND to_regclass('"GatewayAlert"') IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM pg_attribute
         WHERE attrelid = to_regclass('"UsageLog"') AND attname = 'gatewayError' AND NOT attisdropped
       ) AS ready
  `;
  return row?.ready === true;
}

function gatewayConfiguration() {
  try {
    const value: unknown = JSON.parse(process.env.RELAY_GATEWAY_ALLOWED_HOSTS ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return 'unavailable';
    let configured = false;
    for (const [project, hosts] of Object.entries(value)) {
      if (!Array.isArray(hosts) || !hosts.every((host) => typeof host === 'string')) return 'unavailable';
      for (const host of hosts) {
        upstreamUrl(`https://${host.trim().toLowerCase()}/`, project);
        configured = true;
      }
    }
    return configured ? 'configured' : 'disabled';
  } catch {
    return 'unavailable';
  }
}

export function createReadiness(probe = checkDatabase, timeoutMs = 1500) {
  let pending: Promise<boolean> | null = null;
  let cached: { ready: boolean; until: number } | null = null;

  function status(databaseReady: boolean) {
    const gateway = databaseReady ? gatewayConfiguration() : 'unavailable';
    return { ready: databaseReady && gateway !== 'unavailable', databaseReady, gateway };
  }

  return async function readiness() {
    if (cached && Date.now() < cached.until) return status(cached.ready);
    pending ??= Promise.resolve().then(probe).catch(() => false).then((ready) => {
      cached = { ready, until: Date.now() + 2000 };
      return ready;
    }).finally(() => { pending = null; });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), timeoutMs); });
    const databaseReady = await Promise.race([pending, deadline]);
    clearTimeout(timer);
    return status(databaseReady);
  };
}
