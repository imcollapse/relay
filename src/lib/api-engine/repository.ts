import { prisma } from '../db';

export async function resolveValidationProject(hash: string) {
  const service = await prisma.validationService.findUnique({
    where: { hash, revokedAt: null },
    select: { projectId: true },
  });
  return service?.projectId ?? null;
}

export async function findActiveKey(projectId: string, hash: string, now: Date) {
  const matches = await prisma.apiKey.findMany({
    where: {
      projectId, hash, revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    // The legacy hash index is non-unique. Fail closed on ambiguous matches.
    take: 2,
    select: { id: true, scopes: true, lastUsedAt: true, rateLimit: true },
  });
  return matches.length === 1 ? matches[0] : null;
}

export async function touchKey(
  id: string, projectId: string, hash: string, now: Date, cutoff: Date,
) {
  await prisma.apiKey.updateMany({
    where: {
      id, projectId, hash, revokedAt: null,
      AND: [
        { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        { OR: [{ lastUsedAt: null }, { lastUsedAt: { lte: cutoff } }] },
      ],
    },
    data: { lastUsedAt: now },
  });
}
