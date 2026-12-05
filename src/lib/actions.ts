'use server';

import { randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireUserId } from './auth';
import { prisma } from './db';
import { generateApiKey } from './keys';
import { analyticsWindow, rangeSchema, type AnalyticsRange } from './analytics/range';
import { saveOwnedAlertPolicy, type AlertPolicyInput } from './monitoring/alerts';
import { logger } from './logger';
import type { RouteConfig } from './gateway/config';
import { deleteOwnedGatewayRoute, saveOwnedGatewayRoute } from './gateway/management';
import { scopeListSchema } from './api-engine/scopes';
import {
  createOwnedValidationService, revokeOwnedValidationService, rotateOwnedKey,
} from './api-engine/management';

const idSchema = z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/);
const slugSchema = z.string().min(1).max(128).regex(/^[a-z0-9-]+$/);
const projectSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(1000).default(''),
});
const keySchema = z.object({
  projectId: idSchema,
  name: z.string().trim().min(1).max(100),
  scopes: scopeListSchema.optional(),
  rateLimit: z.number().int().min(1).max(2_147_483_647).default(1000),
  expiresAt: z.union([
    z.literal(''),
    z.iso.datetime({ offset: true }).refine((date) => Date.parse(date) > Date.now()),
  ]).optional(),
});

function validate<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error('Invalid input');
  return result.data;
}

async function query<T>(operation: string, run: () => Promise<T>) {
  try {
    return await run();
  } catch {
    logger.error('Database operation failed', { operation });
    throw new Error('Operation failed');
  }
}

export async function createProject(data: z.input<typeof projectSchema>) {
  const userId = await requireUserId();
  const { name, description } = validate(projectSchema, data);
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const slug = `${base || 'project'}-${randomBytes(6).toString('hex')}`;

  const project = await query('createProject', () => prisma.project.create({
    data: { name, description, slug, userId },
    select: { slug: true },
  }));
  revalidatePath('/dashboard');
  return project;
}

export async function getProject(slug: string) {
  const userId = await requireUserId();
  if (!slugSchema.safeParse(slug).success) return null;

  return query('getProject', () => prisma.project.findUnique({
    where: { slug, userId },
    include: {
      apiKeys: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, name: true, prefix: true, rateLimit: true,
          lastUsedAt: true, revokedAt: true, expiresAt: true,
        },
      },
      gatewayRoutes: {
        orderBy: [{ name: 'asc' }, { method: 'asc' }],
        select: {
          id: true, name: true, method: true, upstreamUrl: true, requiredScopes: true,
          timeoutMs: true, maxRequestBytes: true, maxResponseBytes: true,
        },
      },
      validationServices: {
        where: { revokedAt: null },
        orderBy: { createdAt: 'desc' },
        select: { id: true, name: true },
      },
      _count: { select: { apiKeys: true } },
    },
  }));
}

export async function saveGatewayRoute(projectId: string, config: RouteConfig) {
  const userId = await requireUserId();
  validate(idSchema, projectId);
  await query('saveGatewayRoute', () => saveOwnedGatewayRoute(userId, projectId, config));
}

export async function deleteGatewayRoute(id: string) {
  const userId = await requireUserId();
  validate(idSchema, id);
  const deleted = await query('deleteGatewayRoute', () => deleteOwnedGatewayRoute(userId, id));
  if (!deleted) throw new Error('Gateway route not found');
}

export async function listProjects() {
  const userId = await requireUserId();
  return query('listProjects', () => prisma.project.findMany({
    where: { userId },
    orderBy: { updatedAt: 'desc' },
    include: { _count: { select: { apiKeys: true } } },
  }));
}

export async function updateProjectProfile(id: string, input: z.input<typeof projectSchema>) {
  const userId = await requireUserId();
  validate(idSchema, id);
  const data = validate(projectSchema, input);
  const { count } = await query('updateProjectProfile', () => prisma.project.updateMany({
    where: { id, userId },
    data,
  }));
  if (!count) throw new Error('Project not found');
  revalidatePath('/dashboard');
}

export async function deleteProject(id: string) {
  const userId = await requireUserId();
  validate(idSchema, id);
  const { count } = await query('deleteProject', () => prisma.project.deleteMany({ where: { id, userId } }));
  if (!count) throw new Error('Project not found');
  revalidatePath('/dashboard');
}

export async function createApiKey(data: z.input<typeof keySchema>) {
  const userId = await requireUserId();
  const { projectId, name, scopes, rateLimit, expiresAt } = validate(keySchema, data);
  const { key, prefix, hash } = generateApiKey();
  const created = await query('createApiKey', () => prisma.$transaction(async (tx) => {
    const project = await tx.project.findUnique({ where: { id: projectId, userId }, select: { id: true } });
    if (!project) return false;
    // Project ownership has no transfer operation. The foreign key guards concurrent deletion.
    await tx.apiKey.create({
      data: {
        projectId: project.id, name, prefix, hash, rateLimit,
        scopes: scopes ? JSON.stringify(scopes) : '',
        expiresAt: expiresAt ? new Date(expiresAt) : null,
      },
      select: { id: true },
    });
    return true;
  }));
  if (!created) throw new Error('Project not found');
  revalidatePath('/dashboard');
  return { fullKey: key };
}

export async function rotateApiKey(id: string) {
  const userId = await requireUserId();
  validate(idSchema, id);
  const fullKey = await query('rotateApiKey', () => rotateOwnedKey(userId, id));
  if (!fullKey) throw new Error('Active key not found or changed');
  return { fullKey };
}

export async function createValidationService(data: { projectId: string; name: string }) {
  const userId = await requireUserId();
  const { projectId, name } = validate(z.object({
    projectId: idSchema,
    name: z.string().trim().min(1).max(100),
  }), data);
  const token = await query('createValidationService', () => createOwnedValidationService(userId, projectId, name));
  if (!token) throw new Error('Project not found');
  return { token };
}

export async function revokeValidationService(id: string) {
  const userId = await requireUserId();
  validate(idSchema, id);
  const revoked = await query('revokeValidationService', () => revokeOwnedValidationService(userId, id));
  if (!revoked) throw new Error('Active validation service not found');
}

export async function revokeApiKey(id: string) {
  const userId = await requireUserId();
  validate(idSchema, id);
  const { count } = await query('revokeApiKey', () => prisma.apiKey.updateMany({
    where: { id, project: { userId }, revokedAt: null },
    data: { revokedAt: new Date() },
  }));
  if (!count) throw new Error('Active key not found');
  revalidatePath('/dashboard');
}

export async function deleteApiKey(id: string) {
  const userId = await requireUserId();
  validate(idSchema, id);
  const { count } = await query('deleteApiKey', () => prisma.apiKey.deleteMany({
    where: { id, project: { userId } },
  }));
  if (!count) throw new Error('Key not found');
  revalidatePath('/dashboard');
}

export async function saveAlertPolicy(projectId: string, input: AlertPolicyInput) {
  const userId = await requireUserId();
  validate(idSchema, projectId);
  await query('saveAlertPolicy', () => saveOwnedAlertPolicy(userId, projectId, input));
}

export async function getApiKeyUsage(slug: string, apiKeyId: string, page = 1, range: AnalyticsRange = '24h') {
  const userId = await requireUserId();
  if (!slugSchema.safeParse(slug).success || !idSchema.safeParse(apiKeyId).success) return null;
  validate(z.number().int().min(1).max(100), page);
  const { start, end } = analyticsWindow(validate(rangeSchema, range));

  return query('getApiKeyUsage', async () => {
    const project = { userId, slug };
    const apiKey = await prisma.apiKey.findUnique({
      where: { id: apiKeyId, project },
      select: {
        id: true, name: true, prefix: true, revokedAt: true, expiresAt: true,
        rateLimit: true, lastUsedAt: true, scopes: true,
      },
    });
    if (!apiKey) return null;

    const pageSize = 50;
    const rows = await prisma.usageLog.findMany({
      where: { apiKeyId, apiKey: { project }, gateway: true, createdAt: { gte: start, lt: end } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
      select: { id: true, endpoint: true, method: true, status: true, latency: true, createdAt: true },
    });
    return { apiKey, logs: rows.slice(0, pageSize), hasNext: page < 100 && rows.length > pageSize };
  });
}

export async function simulateUsage(apiKeyId: string) {
  const userId = await requireUserId();
  if (process.env.NODE_ENV !== 'development') throw new Error('Usage simulation is disabled');
  validate(idSchema, apiKeyId);

  const now = new Date();
  const endpoints = ['/api/users', '/api/posts', '/api/data', '/api/search', '/api/auth'];
  const methods = ['GET', 'POST', 'PUT', 'DELETE'];
  const statuses = [200, 200, 200, 200, 201, 400, 401, 404, 500];
  const logs = Array.from({ length: 5 + Math.floor(Math.random() * 15) }, () => ({
    apiKeyId,
    endpoint: endpoints[Math.floor(Math.random() * endpoints.length)],
    method: methods[Math.floor(Math.random() * methods.length)],
    status: statuses[Math.floor(Math.random() * statuses.length)],
    latency: Math.floor(Math.random() * 500) + 10,
  }));

  const updated = await query('simulateUsage', () => prisma.$transaction(async (tx) => {
    const { count } = await tx.apiKey.updateMany({
      where: {
        id: apiKeyId, project: { userId }, revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      data: { lastUsedAt: now },
    });
    if (!count) return false;
    await tx.usageLog.createMany({ data: logs });
    return true;
  }));
  if (!updated) throw new Error('Active key not found');
  revalidatePath('/dashboard');
}

export async function getStats() {
  const userId = await requireUserId();
  const project = { userId };
  const now = new Date();
  const [projectCount, keyCount, activeKeyCount] = await query('getStats', () => Promise.all([
    prisma.project.count({ where: project }),
    prisma.apiKey.count({ where: { project } }),
    prisma.apiKey.count({
      where: { project, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    }),
  ]));
  return { projectCount, keyCount, activeKeyCount };
}
