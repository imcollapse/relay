import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/validate/route';
import { prisma } from '@/lib/db';
import { generateApiKey, hashKey } from '@/lib/keys';
import { validateApiKey } from '@/lib/api-engine/validate-key';
import {
  createOwnedValidationService, revokeOwnedValidationService, rotateOwnedKey,
} from '@/lib/api-engine/management';

const integrationUrl = process.env.RELAY_INTEGRATION_DATABASE_URL;

vi.mock('@/lib/db', async () => {
  const { PrismaClient } = await import('@prisma/client');
  const url = process.env.RELAY_INTEGRATION_DATABASE_URL;
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : new PrismaClient() };
});

describe.skipIf(!integrationUrl)('validation endpoint and key management on PostgreSQL', () => {
  const userIds: string[] = [];
  let alice: Awaited<ReturnType<typeof fixture>>;
  let bob: Awaited<ReturnType<typeof fixture>>;
  let otherAliceProject: Awaited<ReturnType<typeof prisma.project.create>>;

  async function fixture() {
    const user = await prisma.user.create({ data: { name: 'Relay integration test' } });
    userIds.push(user.id);
    const project = await prisma.project.create({
      data: { name: 'Fixture', slug: randomUUID(), userId: user.id },
    });
    const token = await createOwnedValidationService(user.id, project.id, 'Fixture');
    if (!token) throw new Error('Could not create validation service fixture');
    return { user, project, token };
  }

  async function issue(projectId: string, options: { scopes?: string; revokedAt?: Date; expiresAt?: Date } = {}) {
    const { key, hash, prefix } = generateApiKey();
    const row = await prisma.apiKey.create({
      data: { projectId, name: 'Fixture', hash, prefix, ...options },
    });
    return { key, row };
  }

  function request(token: string | null, body: unknown, contentType = 'application/json') {
    return POST(new Request('http://localhost/api/v1/validate', {
      method: 'POST',
      headers: {
        'Content-Type': contentType,
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    }));
  }

  async function assertError(response: Response, status: number, code: string) {
    expect(response.status).toBe(status);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ ok: false, error: { code } });
  }

  beforeAll(async () => {
    alice = await fixture();
    bob = await fixture();
    otherAliceProject = await prisma.project.create({
      data: { name: 'Second project with same owner', slug: randomUUID(), userId: alice.user.id },
    });
  });

  afterAll(async () => {
    if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('authenticates service tokens separately and stores only their hashes', async () => {
    const { key } = await issue(alice.project.id);
    const input = { apiKey: key, requiredScopes: [] };
    const service = await prisma.validationService.findUnique({
      where: { hash: hashKey(alice.token) },
      select: { projectId: true, hash: true },
    });
    expect(service).toEqual({ projectId: alice.project.id, hash: hashKey(alice.token) });

    const first = await request(null, input);
    expect(first.headers.get('WWW-Authenticate')).toContain('Bearer');
    await assertError(first, 401, 'SERVICE_UNAUTHORIZED');
    await assertError(await request(key, input), 401, 'SERVICE_UNAUTHORIZED');
    await assertError(await request('av_svc_' + '0'.repeat(64), input), 401, 'SERVICE_UNAUTHORIZED');

    const token = await createOwnedValidationService(alice.user.id, alice.project.id, 'Disposable');
    if (!token) throw new Error('Could not create disposable service');
    const row = await prisma.validationService.findUniqueOrThrow({ where: { hash: hashKey(token) } });
    await expect(revokeOwnedValidationService(bob.user.id, row.id)).resolves.toBe(false);
    expect((await request(token, input)).status).toBe(200);
    await expect(revokeOwnedValidationService(alice.user.id, row.id)).resolves.toBe(true);
    await assertError(await request(token, input), 401, 'SERVICE_UNAUTHORIZED');
    await expect(createOwnedValidationService(bob.user.id, alice.project.id, 'Foreign')).resolves.toBeNull();
  });

  it('validates existing keys and only returns the project and key identifiers', async () => {
    const { key, row } = await issue(alice.project.id);
    const response = await request(alice.token, { apiKey: key, requiredScopes: [] });
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ ok: true, data: { keyId: row.id, projectId: alice.project.id } });
  });

  it('uniformly denies invalid, revoked, expired, foreign and insufficiently scoped keys', async () => {
    const revoked = await issue(alice.project.id, { revokedAt: new Date() });
    const expired = await issue(alice.project.id, { expiresAt: new Date(Date.now() - 1000) });
    const foreign = await issue(bob.project.id);
    const sameOwner = await issue(otherAliceProject.id);
    const scoped = await issue(alice.project.id, { scopes: JSON.stringify(['widgets:read', 'reports:read']) });
    const invalidScopes = await issue(alice.project.id, { scopes: '{"admin":true}' });
    const wildcard = await issue(alice.project.id, { scopes: '["*"]' });

    for (const input of [
      { apiKey: 'invalid', requiredScopes: [] },
      { apiKey: generateApiKey().key, requiredScopes: [] },
      ...[revoked, expired, foreign, sameOwner, invalidScopes].map(({ key }) => ({ apiKey: key, requiredScopes: [] })),
      { apiKey: scoped.key, requiredScopes: ['widgets:read', 'widgets:write'] },
      { apiKey: wildcard.key, requiredScopes: ['widgets:read'] },
    ]) {
      await assertError(await request(alice.token, input), 403, 'ACCESS_DENIED');
    }
    const untouched = await prisma.apiKey.findUniqueOrThrow({ where: { id: scoped.row.id } });
    expect(untouched.lastUsedAt).toBeNull();
    expect((await request(alice.token, {
      apiKey: scoped.key, requiredScopes: ['reports:read', 'widgets:read'],
    })).status).toBe(200);
    expect((await request(bob.token, { apiKey: foreign.key, requiredScopes: [] })).status).toBe(200);
  });

  it('rejects malformed and oversized requests, including a body without Content-Length', async () => {
    const { key } = await issue(alice.project.id);
    await assertError(await request(alice.token, { apiKey: key, requiredScopes: [], projectId: bob.project.id }),
      400, 'INVALID_REQUEST');
    await assertError(await request(alice.token, { apiKey: key }), 400, 'INVALID_REQUEST');
    await assertError(await request(alice.token, { apiKey: key, requiredScopes: [''] }), 400, 'INVALID_REQUEST');
    await assertError(await request(alice.token, { apiKey: key, requiredScopes: [] }, 'text/plain'),
      415, 'UNSUPPORTED_MEDIA_TYPE');
    await assertError(await request(alice.token, { apiKey: 'é'.repeat(4100), requiredScopes: [] }),
      413, 'PAYLOAD_TOO_LARGE');
    const malformed = await POST(new Request('http://localhost', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}`, 'Content-Type': 'application/json' },
      body: '{bad json',
    }));
    await assertError(malformed, 400, 'INVALID_REQUEST');
  });

  it('rotates only owned active keys, preserving IDs, settings and usage history', async () => {
    const { key, row } = await issue(alice.project.id, { scopes: '["widgets:read"]' });
    const expired = await issue(alice.project.id, { expiresAt: new Date(Date.now() - 1000) });
    const revoked = await issue(alice.project.id, { revokedAt: new Date() });
    const usage = await prisma.usageLog.create({ data: { apiKeyId: row.id, endpoint: '/widgets' } });
    await expect(rotateOwnedKey(alice.user.id, expired.row.id)).resolves.toBeNull();
    await expect(rotateOwnedKey(alice.user.id, revoked.row.id)).resolves.toBeNull();
    await expect(rotateOwnedKey(bob.user.id, row.id)).resolves.toBeNull();
    const fresh = await rotateOwnedKey(alice.user.id, row.id);
    if (!fresh) throw new Error('Rotation did not issue a key');

    expect(fresh).not.toBe(key);
    const input = { requiredScopes: ['widgets:read'] };
    await assertError(await request(alice.token, { ...input, apiKey: key }), 403, 'ACCESS_DENIED');
    await expect(validateApiKey(alice.project.id, { ...input, apiKey: fresh })).resolves.toEqual({
      projectId: alice.project.id, keyId: row.id,
    });
    const stored = await prisma.apiKey.findUniqueOrThrow({ where: { id: row.id } });
    expect(stored).toMatchObject({ hash: hashKey(fresh), rateLimit: row.rateLimit, scopes: row.scopes });
    await expect(prisma.usageLog.count({ where: { id: usage.id, apiKeyId: row.id } })).resolves.toBe(1);
  });

  it('coalesces last-used writes and fails closed for duplicate legacy hashes', async () => {
    const { key, row } = await issue(alice.project.id);
    const input = { apiKey: key, requiredScopes: [] };
    expect(await validateApiKey(alice.project.id, input)).not.toBeNull();
    const first = await prisma.apiKey.findUniqueOrThrow({ where: { id: row.id } });
    expect(first.lastUsedAt).toBeInstanceOf(Date);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await validateApiKey(alice.project.id, input)).not.toBeNull();
    const second = await prisma.apiKey.findUniqueOrThrow({ where: { id: row.id } });
    expect(second.lastUsedAt).toEqual(first.lastUsedAt);

    const stale = new Date(Date.now() - 120_000);
    await prisma.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: stale } });
    expect(await validateApiKey(alice.project.id, input)).not.toBeNull();
    const refreshed = await prisma.apiKey.findUniqueOrThrow({ where: { id: row.id } });
    expect(refreshed.lastUsedAt!.getTime()).toBeGreaterThan(stale.getTime());

    await prisma.apiKey.create({
      data: { name: 'Duplicate fixture', projectId: alice.project.id, prefix: row.prefix, hash: row.hash },
    });
    await assertError(await request(alice.token, input), 403, 'ACCESS_DENIED');
  });
});
