import { z } from 'zod';
import { hashKey } from '../keys';
import { findActiveKey, touchKey } from './repository';
import { permitsScopes, scopeListSchema } from './scopes';

export const validationInputSchema = z.strictObject({
  apiKey: z.string().min(1).max(128),
  requiredScopes: scopeListSchema,
});

const keyFormat = /^av_sk_[a-f0-9]{64}$/;
const lastUsedIntervalMs = 60_000;

/**
 * Validate against a project ID obtained from a trusted service or application context.
 * A null decision uniformly covers unusable keys and insufficient permissions.
 */
export async function authenticateApiKey(projectId: string, input: z.input<typeof validationInputSchema>) {
  const parsed = validationInputSchema.safeParse(input);
  if (!parsed.success || !keyFormat.test(parsed.data.apiKey)) return null;

  const now = new Date();
  const hash = hashKey(parsed.data.apiKey);
  const key = await findActiveKey(projectId, hash, now);
  if (!key || !permitsScopes(key.scopes, parsed.data.requiredScopes)) return null;

  const cutoff = new Date(now.getTime() - lastUsedIntervalMs);
  if (!key.lastUsedAt || key.lastUsedAt <= cutoff) {
    await touchKey(key.id, projectId, hash, now, cutoff);
  }
  return { keyId: key.id, projectId, rateLimit: key.rateLimit };
}

export async function validateApiKey(projectId: string, input: z.input<typeof validationInputSchema>) {
  const identity = await authenticateApiKey(projectId, input);
  return identity ? { keyId: identity.keyId, projectId: identity.projectId } : null;
}
