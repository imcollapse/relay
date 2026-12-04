import { createGateway } from '@/lib/gateway/handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const gateway = createGateway();

function handle(request: Request, { params }: { params: { project: string; route: string } }) {
  return gateway(request, params);
}

export { handle as GET, handle as HEAD, handle as POST, handle as PUT, handle as PATCH,
  handle as DELETE, handle as OPTIONS };
