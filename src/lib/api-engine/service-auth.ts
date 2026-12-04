import { randomBytes } from 'node:crypto';
import { hashKey } from '../keys';
import { resolveValidationProject } from './repository';

const prefix = 'av_svc_';
const serviceHeader = /^Bearer (av_svc_[a-f0-9]{64})$/i;

export function generateServiceToken() {
  const token = prefix + randomBytes(32).toString('hex');
  return { token, hash: hashKey(token) };
}

export async function authenticateValidationService(authorization: string | null) {
  const match = authorization?.match(serviceHeader);
  if (!match || !match[1].startsWith(prefix)) return null;
  return resolveValidationProject(hashKey(match[1]));
}
