import { authenticateValidationService } from '@/lib/api-engine/service-auth';
import { validateApiKey, validationInputSchema } from '@/lib/api-engine/validate-key';
import { validationErrorStatus, type ValidationError, type ValidationResponse } from '@/lib/integration/contract';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
const maxBytes = 8192;

function respond(body: ValidationResponse, status = 200) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (status === 401) headers.set('WWW-Authenticate', 'Bearer realm="Relay validation"');
  return Response.json(body, { status, headers });
}

function fail(code: ValidationError) {
  return respond({ ok: false, error: { code } }, validationErrorStatus[code]);
}

async function readInput(request: Request) {
  const stream = request.body;
  if (!stream) return { error: 'INVALID_REQUEST' } as const;

  let text = '';
  let bytes = 0;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        return { error: 'PAYLOAD_TOO_LARGE' } as const;
      }
      text += decoder.decode(value, { stream: true });
    }

    const input = validationInputSchema.safeParse(JSON.parse(text + decoder.decode()));
    return input.success ? { data: input.data } : { error: 'INVALID_REQUEST' } as const;
  } catch {
    return { error: 'INVALID_REQUEST' } as const;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  try {
    const projectId = await authenticateValidationService(request.headers.get('authorization'));
    if (!projectId) return fail('SERVICE_UNAUTHORIZED');

    const mediaType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (mediaType !== 'application/json') return fail('UNSUPPORTED_MEDIA_TYPE');
    if (Number(request.headers.get('content-length')) > maxBytes) return fail('PAYLOAD_TOO_LARGE');

    const input = await readInput(request);
    if (input.error) return fail(input.error);
    const identity = await validateApiKey(projectId, input.data);
    return identity ? respond({ ok: true, data: identity }) : fail('ACCESS_DENIED');
  } catch {
    logger.error('Validation service operation failed');
    return fail('SERVICE_UNAVAILABLE');
  }
}
