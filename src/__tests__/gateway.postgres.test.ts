import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type RequestOptions, type Server } from 'node:https';
import type { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { TLSSocket } from 'node:tls';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { prisma } from '@/lib/db';
import { createGateway } from '@/lib/gateway/handler';
import { resolveDestination } from '@/lib/gateway/destination';
import { consumeGatewayQuota } from '@/lib/rate-limiter';
import { deleteOwnedGatewayRoute, saveOwnedGatewayRoute } from '@/lib/gateway/management';
import { pruneGatewayUsage } from '@/lib/gateway/usage';
import { generateApiKey } from '@/lib/keys';

const tlsFixture = vi.hoisted(() => ({ port: 0, cert: '' }));

vi.mock('node:https', async (importOriginal) => {
  const https = await importOriginal<typeof import('node:https')>();
  return {
    ...https,
    // Only the fixture port and CA differ. The production transport supplies SNI, TLS checks and pinned lookup.
    request: (options: RequestOptions, callback: (response: IncomingMessage) => void) =>
      https.request({ ...options, port: tlsFixture.port, ca: tlsFixture.cert }, callback),
  };
});

vi.mock('@/lib/db', async () => {
  const { PrismaClient } = await import('@prisma/client');
  const url = process.env.RELAY_INTEGRATION_DATABASE_URL;
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : new PrismaClient() };
});

const databaseUrl = process.env.RELAY_INTEGRATION_DATABASE_URL;

describe.skipIf(!databaseUrl)('gateway using PostgreSQL and a controlled HTTPS upstream', () => {
  const ids: string[] = [];
  const main = 'upstream.example.com';
  let directory: string;
  let server: Server;
  let secondDb: PrismaClient;
  let first: Awaited<ReturnType<typeof project>>;
  let second: Awaited<ReturnType<typeof project>>;
  let forwarded = 0;
  let observation: {
    method?: string; path?: string; body: string; stripped: boolean; contentType?: string; sni: string | false;
  } | undefined;

  const resolveFixture = async () => ({ address: '127.0.0.1', family: 4 as const });
  const gateway = createGateway({ resolve: resolveFixture });

  async function project() {
    const { id } = await prisma.user.create({ data: {} });
    ids.push(id);
    return prisma.project.create({ data: { name: 'Gateway test', slug: randomUUID(), userId: id } });
  }

  async function key(options: { projectId?: string; scopes?: string; revokedAt?: Date; expiresAt?: Date; rateLimit?: number } = {}) {
    const { key, hash, prefix } = generateApiKey();
    const record = await prisma.apiKey.create({
      data: { projectId: first.id, name: 'Fixture', prefix, hash, scopes: '["widgets:read"]', ...options },
    });
    return { key, id: record.id };
  }

  async function mapping(name: string, path: string, overrides: {
    method?: 'GET' | 'POST'; timeoutMs?: number; maxRequestBytes?: number; maxResponseBytes?: number; hostname?: string;
  } = {}) {
    const { hostname = main, method = 'GET', ...settings } = overrides;
    await saveOwnedGatewayRoute(first.userId, first.id, {
      name, method, upstreamUrl: `https://${hostname}${path}`, requiredScopes: ['widgets:read'], ...settings,
    });
  }

  function invoke(secret: string | null, route: string, options: RequestInit & { query?: string } = {}, handler = gateway) {
    const { query = '', ...init } = options;
    const headers = new Headers(init.headers);
    if (secret) headers.set('authorization', 'Bearer ' + secret);
    return handler(new Request(`http://localhost/api/v1/gateway/${first.slug}/${route}${query}`, {
      ...init, headers,
    }), { project: first.slug, route });
  }

  async function error(response: Response, status: number, code: string) {
    expect(response.status).toBe(status);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ ok: false, error: { code } });
  }

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'relay-gateway-'));
    const privateKey = join(directory, 'key.pem');
    const certPath = join(directory, 'cert.pem');
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '1',
      '-keyout', privateKey, '-out', certPath, '-subj', `/CN=${main}`,
      '-addext', `subjectAltName=DNS:${main}`,
    ], { stdio: 'ignore' });
    tlsFixture.cert = readFileSync(certPath, 'utf8');

    server = createServer({ key: readFileSync(privateKey), cert: tlsFixture.cert }, async (request, response) => {
      forwarded++;
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      observation = {
        path: request.url, method: request.method, body: Buffer.concat(chunks).toString(),
        stripped: !['authorization', 'cookie', 'x-api-key', 'x-forwarded-for', 'accept-language']
          .some((name) => request.headers[name] !== undefined),
        sni: (request.socket as TLSSocket & { servername: string | false }).servername,
        contentType: request.headers['content-type'],
      };
      const path = request.url?.split('?')[0];
      if (path === '/redirect') {
        response.writeHead(302, { Location: 'http://169.254.169.254/fixture' }).end();
      } else if (path === '/slow') {
        const timer = setTimeout(() => response.end('late'), 1000);
        response.on('close', () => clearTimeout(timer));
      } else if (path === '/large') {
        response.write('12345');
        response.end('67890');
      } else if (path === '/encoded') {
        response.writeHead(200, { 'Content-Encoding': 'gzip' }).end('fixture');
      } else {
        response.writeHead(201, {
          'Content-Type': 'application/json',
          'Set-Cookie': 'fixture=value',
          'X-Internal': 'fixture',
          'Access-Control-Allow-Origin': '*',
          'Connection': 'close, etag',
          ETag: 'not-forwarded',
          'Content-Language': 'en',
        }).end('{"fixture":true}');
      }
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    tlsFixture.port = (server.address() as AddressInfo).port;
    first = await project();
    second = await project();
    vi.stubEnv('RELAY_GATEWAY_ALLOWED_HOSTS', JSON.stringify({
      [first.slug]: [main, 'wrong.example.com'],
      [second.slug]: ['second.example.com'],
    }));
    secondDb = new PrismaClient({ datasourceUrl: databaseUrl });
    await mapping('widgets', '/widgets');
  });

  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (directory) rmSync(directory, { recursive: true, force: true });
    if (ids.length) await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await secondDb?.$disconnect();
    await prisma.$disconnect();
    vi.unstubAllEnvs();
  });

  it('maps a fixed HTTPS path and forwards the method, query and body without credential headers', async () => {
    await mapping('create-widget', '/fixed/widgets', { method: 'POST' });
    const credential = await key();
    const response = await invoke(credential.key, 'create-widget', {
      method: 'POST', query: '?sort=asc&tag=a%2Bb&tag=z', body: '{"name":"fixture"}',
      headers: {
        'Content-Type': 'application/json', 'Accept-Language': 'en', Connection: 'accept-language',
        Cookie: 'fixture=private', 'X-Api-Key': 'fixture', 'X-Forwarded-For': '192.0.2.10',
      },
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ fixture: true });
    expect(observation).toEqual({
      method: 'POST', path: '/fixed/widgets?sort=asc&tag=a%2Bb&tag=z', body: '{"name":"fixture"}',
      stripped: true, sni: main, contentType: 'application/json',
    });
    expect(response.headers.get('content-language')).toBe('en');
    expect(response.headers.get('content-security-policy')).toContain('sandbox');
    for (const header of ['set-cookie', 'x-internal', 'access-control-allow-origin', 'etag', 'connection']) {
      expect(response.headers.has(header)).toBe(false);
    }
    const usage = await prisma.usageLog.findMany({
      where: { apiKeyId: credential.id },
      select: { gateway: true, endpoint: true, method: true, status: true, latency: true, ip: true, createdAt: true },
    });
    expect(usage).toEqual([{
      gateway: true, endpoint: 'gateway/create-widget', method: 'POST', status: 201,
      latency: expect.any(Number), ip: '', createdAt: expect.any(Date),
    }]);
  });

  it('isolates projects and checks expiry, revocation and all required scopes', async () => {
    const original = forwarded;
    const denied = await Promise.all([
      key({ expiresAt: new Date(Date.now() - 1000) }), key({ revokedAt: new Date() }),
      key({ scopes: '["widgets:write"]' }), key({ projectId: second.id }),
    ]);
    await error(await invoke(null, 'widgets'), 401, 'KEY_REQUIRED');
    for (const credential of [...denied, { key: generateApiKey().key }]) {
      await error(await invoke(credential.key, 'widgets'), 403, 'ACCESS_DENIED');
    }
    expect(forwarded).toBe(original);
    const existing = await prisma.gatewayRoute.findFirstOrThrow({ where: { projectId: first.id, name: 'widgets' } });
    await expect(deleteOwnedGatewayRoute(second.userId, existing.id)).resolves.toBe(false);
    await expect(saveOwnedGatewayRoute(second.userId, first.id, {
      name: 'widgets', method: 'GET', upstreamUrl: `https://${main}/other`, requiredScopes: [],
    })).rejects.toMatchObject({ code: 'P2025' });
    await expect(saveOwnedGatewayRoute(second.userId, second.id, {
      name: 'widgets', method: 'GET', upstreamUrl: `https://${main}/widgets`, requiredScopes: [],
    })).rejects.toThrow();
    expect((await prisma.gatewayRoute.findUniqueOrThrow({ where: { id: existing.id } })).upstreamUrl)
      .toBe(`https://${main}/widgets`);
  });

  it('enforces one quota across two application handlers and independent PostgreSQL pools', async () => {
    const secondGateway = createGateway({
      resolve: resolveFixture,
      consume: (id, limit, observation) => consumeGatewayQuota(id, limit, observation, secondDb),
    });
    const credential = await key({ rateLimit: 5 });
    const results = await Promise.all(Array.from({ length: 22 }, (_, index) => invoke(
      credential.key, 'widgets', {}, index % 2 === 0 ? secondGateway : gateway,
    )));
    const allowed = results.filter(({ status }) => status === 201);
    const denied = results.filter(({ status }) => status === 429);
    expect(allowed).toHaveLength(5);
    expect(denied).toHaveLength(17);
    expect(allowed.map((item) => Number(item.headers.get('ratelimit-remaining'))).sort()).toEqual([0, 1, 2, 3, 4]);
    for (const response of denied) {
      expect(response.headers.get('ratelimit-limit')).toBe('5');
      expect(response.headers.get('ratelimit-remaining')).toBe('0');
      expect(response.headers.get('retry-after')).toBe(response.headers.get('ratelimit-reset'));
      expect(Number(response.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
      await error(response, 429, 'RATE_LIMITED');
    }
    expect(await prisma.usageLog.count({ where: { apiKeyId: credential.id } })).toBe(5);

    await prisma.gatewayQuota.update({
      where: { apiKeyId: credential.id }, data: { windowStart: new Date(Date.UTC(2000, 0, 1)) },
    });
    const nextWindow = await invoke(credential.key, 'widgets');
    expect(nextWindow.status).toBe(201);
    expect(nextWindow.headers.get('ratelimit-remaining')).toBe('4');
  });

  it('fails closed on a quota failure or a disallowed DNS answer', async () => {
    const credential = await key();
    const original = forwarded;
    const noQuota = createGateway({
      resolve: resolveFixture,
      consume: async () => { throw new Error('Internal fixture details'); },
    });
    const unsafe = createGateway({
      resolve: (host) => resolveDestination(host, async () => [
        { address: '8.8.8.8', family: 4 }, { address: '169.254.169.254', family: 4 },
      ]),
    });
    await error(await invoke(credential.key, 'widgets', {}, noQuota), 503, 'GATEWAY_UNAVAILABLE');
    await error(await invoke(credential.key, 'widgets', {}, unsafe), 502, 'UNSAFE_UPSTREAM');
    expect(forwarded).toBe(original);
  });

  it('rejects upstream redirects, bad TLS identity, timeouts, encoding and oversized upstream bodies', async () => {
    await mapping('redirect', '/redirect');
    await mapping('bad-tls', '/widgets', { hostname: 'wrong.example.com' });
    await mapping('slow', '/slow', { timeoutMs: 150 });
    await mapping('response-limit', '/large', { maxResponseBytes: 5 });
    await mapping('encoded', '/encoded');
    const credential = await key();
    const original = forwarded;
    await error(await invoke(credential.key, 'redirect'), 502, 'UPSTREAM_REDIRECT');
    expect(forwarded).toBe(original + 1);
    await error(await invoke(credential.key, 'bad-tls'), 502, 'UPSTREAM_FAILURE');
    expect(forwarded).toBe(original + 1);
    await error(await invoke(credential.key, 'slow'), 504, 'UPSTREAM_TIMEOUT');
    await error(await invoke(credential.key, 'response-limit'), 502, 'RESPONSE_TOO_LARGE');
    await error(await invoke(credential.key, 'encoded'), 502, 'UPSTREAM_ENCODING');
  });

  it('bounds streamed request payloads and rejects keys copied into a query or body', async () => {
    await mapping('size', '/widgets', { method: 'POST', maxRequestBytes: 5 });
    await mapping('body', '/widgets', { method: 'POST' });
    const credential = await key();
    const original = forwarded;
    await error(await invoke(credential.key, 'size', { method: 'POST', body: 'abcdef' }), 413, 'PAYLOAD_TOO_LARGE');
    await error(await invoke(credential.key, 'widgets', { query: '?copy=' + encodeURIComponent(credential.key) }),
      400, 'INVALID_REQUEST');
    await error(await invoke(credential.key, 'body', { method: 'POST', body: credential.key }),
      400, 'INVALID_REQUEST');
    await error(await invoke(credential.key, 'body', {
      method: 'POST', body: 'fixture', headers: { 'Content-Encoding': 'gzip' },
    }), 415, 'UNSUPPORTED_ENCODING');
    expect(forwarded).toBe(original);
  });

  it('prunes only aged gateway events', async () => {
    const credential = await key();
    const createdAt = new Date(Date.now() - 31 * 24 * 3_600_000);
    const old = await prisma.usageLog.create({
      data: { apiKeyId: credential.id, createdAt, endpoint: 'gateway/widgets', gateway: true },
    });
    const legacy = await prisma.usageLog.create({
      data: { apiKeyId: credential.id, createdAt, endpoint: 'legacy' },
    });
    await pruneGatewayUsage();
    expect(await prisma.usageLog.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await prisma.usageLog.findUnique({ where: { id: legacy.id } })).not.toBeNull();
  });
});
