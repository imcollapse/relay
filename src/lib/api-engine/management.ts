import { generateApiKey } from '../keys';
import { prisma } from '../db';
import { generateServiceToken } from './service-auth';

export async function rotateOwnedKey(userId: string, id: string) {
  const now = new Date();
  const where = {
    id,
    project: { userId },
    revokedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
  const existing = await prisma.apiKey.findUnique({ where, select: { hash: true } });
  if (!existing) return null;

  const { key, hash, prefix } = generateApiKey();
  const { count } = await prisma.apiKey.updateMany({
    // A concurrent rotation that has changed the hash must win over this stale read.
    where: { ...where, hash: existing.hash },
    data: { hash, prefix },
  });
  return count === 1 ? key : null;
}

export async function createOwnedValidationService(userId: string, projectId: string, name: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId, userId },
    select: { id: true },
  });
  if (!project) return null;

  const { token, hash } = generateServiceToken();
  await prisma.validationService.create({
    data: { projectId: project.id, name, hash },
    select: { id: true },
  });
  return token;
}

export async function revokeOwnedValidationService(userId: string, id: string) {
  const { count } = await prisma.validationService.updateMany({
    where: { id, project: { userId }, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count === 1;
}
