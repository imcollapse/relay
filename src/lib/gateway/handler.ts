import { authenticateApiKey } from '../api-engine/validate-key';
import { routeConfigSchema, projectSlugSchema, routeNameSchema } from './config';
import { resolveDestination, upstreamUrl, UnsafeDestination } from './destination';
import { forwardHttps, TransportError } from './transport';
import { consumeGatewayQuota } from '../rate-limiter';
import { completeGatewayUsage, maintainGatewayTelemetry } from './usage';
import { prisma } from '../db';
import { logger } from '../logger';

const codes = {
  INVALID_REQUEST: 400,
  KEY_REQUIRED: 401,
  ACCESS_DENIED: 403,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_ENCODING: 415,
  RATE_LIMITED: 429,
  UNSAFE_UPSTREAM: 502,
  UPSTREAM_REDIRECT: 502,
  RESPONSE_TOO_LARGE: 502,
  UPSTREAM_ENCODING: 502,
  UPSTREAM_FAILURE: 502,
  GATEWAY_UNAVAILABLE: 503,
  UPSTREAM_TIMEOUT: 504,
} as const;
type ErrorCode = keyof typeof codes;

class GatewayError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

function rejectWith(code: ErrorCode, headers = responseHeaders()) {
  if (code === 'KEY_REQUIRED') headers.set('WWW-Authenticate', 'Bearer realm="Relay gateway"');
  return Response.json({ ok: false, error: { code } }, { status: codes[code], headers });
}

function responseHeaders() {
  return new Headers({
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "sandbox; default-src 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
}

function connectionTokens(value: string | null) {
  return new Set(value?.toLowerCase().split(',').map((token) => token.trim()));
}

function outboundHeaders(headers: Headers, body: Uint8Array | undefined, authKey: string) {
  const result: Record<string, string> = { 'accept-encoding': 'identity' };
  const excluded = connectionTokens(headers.get('connection'));
  for (const name of [
    'accept', 'accept-language', 'content-type', 'if-match', 'if-none-match',
    'if-modified-since', 'if-unmodified-since', 'range', 'if-range',
  ]) {
    const value = headers.get(name);
    if (value && !excluded.has(name) && !value.includes(authKey)) result[name] = value;
  }
  if (body) result['content-length'] = String(body.byteLength);
  return result;
}

function relayResponseHeaders(source: Record<string, string | string[] | undefined>, result: Headers) {
  const connection = source.connection;
  const excluded = connectionTokens(Array.isArray(connection) ? connection.join(',') : connection ?? null);
  // Exclude cookies, redirects, content encodings, CORS, auth challenges, and transport headers.
  for (const name of [
    'content-type', 'content-language', 'content-range', 'accept-ranges', 'etag', 'last-modified',
  ]) {
    const value = source[name];
    if (typeof value === 'string' && !excluded.has(name)) result.set(name, value);
  }
}

async function readBody(request: Request, limit: number, signal: AbortSignal): Promise<Uint8Array | undefined> {
  const encoding = request.headers.get('content-encoding');
  if (encoding && encoding.toLowerCase() !== 'identity') throw new GatewayError('UNSUPPORTED_ENCODING');
  if (Number(request.headers.get('content-length')) > limit) throw new GatewayError('PAYLOAD_TOO_LARGE');
  if (!request.body) return undefined;
  if (request.method === 'GET' || request.method === 'HEAD') throw new GatewayError('INVALID_REQUEST');

  const reader = request.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        cancel();
        throw new GatewayError('PAYLOAD_TOO_LARGE');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, bytes);
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

async function withAbort<T>(work: Promise<T>, signal: AbortSignal) {
  let abort: () => void = () => {};
  const stopped = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
  try {
    return await Promise.race([work, stopped]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

function parseStoredRoute(row: {
  name: string; method: string; upstreamUrl: string; requiredScopes: string;
  timeoutMs: number; maxRequestBytes: number; maxResponseBytes: number;
}) {
  try {
    const config = routeConfigSchema.safeParse({
      ...row, requiredScopes: JSON.parse(row.requiredScopes || '[]') as unknown,
    });
    return config.success ? config.data : null;
  } catch {
    return null;
  }
}

// Dependency injection is used by controlled upstream fixtures. The HTTP route always uses the defaults.
export function createGateway({
  resolve = resolveDestination,
  forward = forwardHttps,
  consume = consumeGatewayQuota,
} = {}) {
  return async function gateway(request: Request, params: { project: string; route: string }) {
    const started = performance.now();
    const headers = responseHeaders();
    const auth = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i);
    if (!auth || auth[1].length > 128) return rejectWith('KEY_REQUIRED', headers);
    const authKey = auth[1];
    if (!projectSlugSchema.safeParse(params.project).success || !routeNameSchema.safeParse(params.route).success) {
      return rejectWith('INVALID_REQUEST', headers);
    }

    let access;
    let config;
    let eventId: string;
    try {
      const row = await prisma.gatewayRoute.findFirst({
        where: { project: { slug: params.project }, name: params.route, method: request.method },
        select: {
          projectId: true, name: true, method: true, upstreamUrl: true, requiredScopes: true,
          timeoutMs: true, maxRequestBytes: true, maxResponseBytes: true,
        },
      });
      if (!row) return rejectWith('ACCESS_DENIED', headers);
      const { projectId, ...stored } = row;
      config = parseStoredRoute(stored);
      if (!config) return rejectWith('GATEWAY_UNAVAILABLE', headers);
      access = await authenticateApiKey(projectId, { apiKey: authKey, requiredScopes: config.requiredScopes });
      if (!access) return rejectWith('ACCESS_DENIED', headers);

      const quota = await consume(access.keyId, access.rateLimit, {
        route: `gateway/${config.name}`, method: request.method,
      });
      headers.set('RateLimit-Limit', String(quota.limit));
      headers.set('RateLimit-Remaining', String(quota.remaining));
      headers.set('RateLimit-Reset', String(quota.resetSeconds));
      if (!quota.allowed) {
        headers.set('Retry-After', String(quota.resetSeconds));
        await maintainGatewayTelemetry(access.projectId);
        return rejectWith('RATE_LIMITED', headers);
      }
      if (!quota.eventId) throw new Error('Admission telemetry unavailable');
      eventId = quota.eventId;
    } catch {
      logger.error('Gateway authorization or quota unavailable');
      return rejectWith('GATEWAY_UNAVAILABLE', headers);
    }

    const timeout = AbortSignal.timeout(config.timeoutMs);
    const signal = AbortSignal.any([timeout, request.signal]);
    let response: Response;
    let gatewayError: string | null = null;
    let waitingForUpstream = false;
    try {
      const url = upstreamUrl(config.upstreamUrl, params.project);
      url.search = new URL(request.url).search;
      if (url.search.length > 8192
        || Array.from(url.searchParams).some(([name, value]) => name.includes(authKey) || value.includes(authKey))) {
        throw new GatewayError('INVALID_REQUEST');
      }
      const body = await readBody(request, config.maxRequestBytes, signal);
      if (body && Buffer.from(body.buffer, body.byteOffset, body.byteLength).includes(authKey)) {
        throw new GatewayError('INVALID_REQUEST');
      }
      waitingForUpstream = true;
      const destination = await withAbort(resolve(url.hostname), signal);
      const result = await forward({
        url, destination, body, method: request.method,
        headers: outboundHeaders(request.headers, body, authKey),
        maxResponseBytes: config.maxResponseBytes, signal,
      });
      if (result.status >= 500) gatewayError = 'UPSTREAM_HTTP_ERROR';
      const bodyless = request.method === 'HEAD' || [204, 205, 304].includes(result.status);
      // Only copy upstream headers to successful pass-through responses.
      const passHeaders = new Headers(headers);
      relayResponseHeaders(result.headers, passHeaders);
      response = new Response(bodyless ? null : result.body, { status: result.status, headers: passHeaders });
    } catch (error) {
      const code = timeout.aborted ? 'UPSTREAM_TIMEOUT'
        : error instanceof GatewayError || error instanceof TransportError ? error.code
          : error instanceof UnsafeDestination ? 'UNSAFE_UPSTREAM' : 'UPSTREAM_FAILURE';
      if (timeout.aborted && !waitingForUpstream) gatewayError = 'REQUEST_TIMEOUT';
      else if (request.signal.aborted && !timeout.aborted) gatewayError = 'CLIENT_ABORTED';
      else gatewayError = code;
      response = rejectWith(code, headers);
    }

    await completeGatewayUsage(eventId, {
      status: response.status, latency: Math.round(performance.now() - started), gatewayError,
    });
    await maintainGatewayTelemetry(access.projectId);
    return response;
  };
}
