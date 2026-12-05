import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '../lib/auth';
import { hashKey } from '../lib/keys';
import { prisma } from '../lib/db';
import {
  createApiKey, createProject, deleteApiKey, deleteProject, getApiKeyUsage,
  getProject, getStats, listProjects, revokeApiKey, simulateUsage,
  rotateApiKey, createValidationService, revokeValidationService, saveGatewayRoute, deleteGatewayRoute, updateProjectProfile,
} from '../lib/actions';

const db = vi.hoisted(() => ({
  account: { create: vi.fn() },
  validationService: { create: vi.fn(), updateMany: vi.fn() },
  project: { updateMany: vi.fn(), create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn(), count: vi.fn() },
  apiKey: { create: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn(), count: vi.fn() },
  usageLog: { findMany: vi.fn(), aggregate: vi.fn(), count: vi.fn(), createMany: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('../lib/db', () => ({ prisma: db }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
}));

const userId = 'alice';
const projectId = 'project-bob';
const apiKeyId = 'key-bob';
const slug = 'bobs-project';
const project = { userId };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(redirect).mockImplementation(() => { throw new Error('Redirected to login'); });
  vi.mocked(getServerSession).mockResolvedValue({ user: { id: userId } });
  db.$transaction.mockImplementation(async (run) => run(prisma));
});

describe('server action authorization', () => {
  it('redirects unauthenticated callers before querying or mutating data', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null);
    for (const call of [
      () => createProject({ name: 'Example' }), () => getProject(slug), listProjects,
      () => updateProjectProfile(projectId, { name: 'No access' }),
      () => deleteProject(projectId), () => createApiKey({ projectId, name: 'Example' }),
      () => revokeApiKey(apiKeyId), () => deleteApiKey(apiKeyId),
      () => saveGatewayRoute(projectId, {
        name: 'widgets', method: 'GET', upstreamUrl: 'https://api.example.com/widgets', requiredScopes: [],
      }),
      () => deleteGatewayRoute('foreign-route'),
      () => rotateApiKey(apiKeyId),
      () => createValidationService({ projectId, name: 'Service' }),
      () => revokeValidationService('foreign-service'),
      () => getApiKeyUsage(slug, apiKeyId), () => simulateUsage(apiKeyId), getStats,
    ]) {
      await expect(call()).rejects.toThrow('Redirected to login');
    }
    expect(redirect).toHaveBeenCalledWith('/login');
    expect(db.project.findUnique).not.toHaveBeenCalled();
    expect(db.project.create).not.toHaveBeenCalled();
    expect(db.apiKey.updateMany).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.validationService.create).not.toHaveBeenCalled();
    expect(db.validationService.updateMany).not.toHaveBeenCalled();
  });

  it('filters project reads and deletions by the session owner', async () => {
    db.project.findUnique.mockResolvedValue(null);
    db.project.deleteMany.mockResolvedValue({ count: 0 });

    await listProjects();
    expect(db.project.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: project }));
    await expect(getProject(slug)).resolves.toBeNull();
    expect(db.project.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { slug, userId } }));
    await expect(deleteProject(projectId)).rejects.toThrow('Project not found');
    expect(db.project.deleteMany).toHaveBeenCalledWith({ where: { id: projectId, userId } });
  });

  it('applies project profile updates only to the resolved owner', async () => {
    db.project.updateMany.mockResolvedValue({ count: 0 });
    await expect(updateProjectProfile(projectId, { name: ' Updated project ' })).rejects.toThrow('Project not found');
    expect(db.project.updateMany).toHaveBeenCalledWith({
      where: { id: projectId, userId }, data: { name: 'Updated project', description: '' },
    });
  });

  it('rejects cross-account key creation, revocation, and deletion', async () => {
    db.project.findUnique.mockResolvedValue(null);
    db.apiKey.updateMany.mockResolvedValue({ count: 0 });
    db.apiKey.deleteMany.mockResolvedValue({ count: 0 });

    await expect(createApiKey({ projectId, name: 'Example' })).rejects.toThrow('Project not found');
    expect(db.project.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: projectId, userId } }));
    expect(db.apiKey.create).not.toHaveBeenCalled();
    await expect(revokeApiKey(apiKeyId)).rejects.toThrow('Active key not found');
    expect(db.apiKey.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: apiKeyId, project, revokedAt: null },
    }));
    await expect(deleteApiKey(apiKeyId)).rejects.toThrow('Key not found');
    expect(db.apiKey.deleteMany).toHaveBeenCalledWith({ where: { id: apiKeyId, project } });
  });

  it('checks owner and project slug before reading analytics', async () => {
    db.apiKey.findUnique.mockResolvedValue(null);
    await expect(getApiKeyUsage(slug, apiKeyId)).resolves.toBeNull();
    expect(db.apiKey.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: apiKeyId, project: { userId, slug } },
    }));
    expect(db.usageLog.findMany).not.toHaveBeenCalled();
  });

  it('scopes dashboard totals and usage queries to the session owner', async () => {
    await getStats();
    expect(db.project.count).toHaveBeenCalledWith({ where: project });
    expect(db.apiKey.count).toHaveBeenCalledWith({ where: { project } });
    expect(db.apiKey.count).toHaveBeenCalledWith({ where: expect.objectContaining({ project, revokedAt: null }) });
    expect(db.usageLog.count).not.toHaveBeenCalled();

    db.apiKey.findUnique.mockResolvedValue({ id: apiKeyId });
    db.usageLog.findMany.mockResolvedValue(Array.from({ length: 51 }, (_, id) => ({ id })));
    const where = {
      apiKeyId, apiKey: { project: { userId, slug } }, gateway: true,
      createdAt: { gte: expect.any(Date), lt: expect.any(Date) },
    };
    const result = await getApiKeyUsage(slug, apiKeyId, 2, '7d');
    expect(result?.hasNext).toBe(true);
    expect(result?.logs).toHaveLength(50);
    expect(db.usageLog.findMany).toHaveBeenCalledWith(expect.objectContaining({ where, skip: 50, take: 51 }));
  });

  it('rejects malformed payloads before writing', async () => {
    await expect(createProject({ name: ' ' })).rejects.toThrow('Invalid input');
    await expect(createApiKey({ projectId, name: 'Example', rateLimit: 2 ** 31 })).rejects.toThrow('Invalid input');
    await expect(createApiKey({ projectId, name: 'Example', expiresAt: '2020-01-01T00:00:00Z' }))
      .rejects.toThrow('Invalid input');
    await expect(getApiKeyUsage(slug, apiKeyId, Infinity)).rejects.toThrow('Invalid input');
    expect(db.project.create).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('stores a key hash and returns only the one-time secret', async () => {
    db.project.findUnique.mockResolvedValue({ id: 'owned-project' });
    const result = await createApiKey({ projectId: 'owned-project', name: 'Example' });
    expect(result).toEqual({ fullKey: expect.stringMatching(/^av_sk_[a-f0-9]{64}$/) });
    expect(db.apiKey.create).toHaveBeenCalledWith({
      data: {
        projectId: 'owned-project', name: 'Example', hash: hashKey(result.fullKey),
        prefix: result.fullKey.slice(0, 14), rateLimit: 1000, expiresAt: null, scopes: '',
      },
      select: { id: true },
    });
  });

  it('disables simulation in production and filters development writes by ownership', async () => {
    try {
      vi.stubEnv('NODE_ENV', 'production');
      await expect(simulateUsage(apiKeyId)).rejects.toThrow('Usage simulation is disabled');
      expect(db.$transaction).not.toHaveBeenCalled();

      vi.stubEnv('NODE_ENV', 'development');
      db.apiKey.updateMany.mockResolvedValue({ count: 0 });
      await expect(simulateUsage(apiKeyId)).rejects.toThrow('Active key not found');
      expect(db.apiKey.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ id: apiKeyId, project, revokedAt: null }),
      }));
      expect(db.usageLog.createMany).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('GitHub account storage', () => {
  it('persists the provider identity without retaining OAuth tokens', async () => {
    const identity = { userId, type: 'oauth', provider: 'github', providerAccountId: '123' } as const;
    await authOptions.adapter!.linkAccount!({
      ...identity,
      access_token: 'mock-access-token',
      refresh_token: 'mock-refresh-token',
    });
    expect(db.account.create).toHaveBeenCalledWith({
      data: identity,
      select: { id: true },
    });
  });
});
