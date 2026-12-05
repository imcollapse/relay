import { createReadiness } from '@/lib/monitoring/readiness';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const check = createReadiness();

export async function GET() {
  const { ready, databaseReady, gateway } = await check();
  return Response.json({
    status: ready ? 'ready' : 'unavailable', database: databaseReady ? 'ready' : 'unavailable', gateway,
  }, {
    status: ready ? 200 : 503, headers: { 'Cache-Control': 'no-store' },
  });
}
