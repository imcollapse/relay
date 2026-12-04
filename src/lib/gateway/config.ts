import { z } from 'zod';
import { scopeListSchema } from '../api-engine/scopes';

import { gatewayMethods } from './methods';
export const routeNameSchema = z.string().min(1).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const projectSlugSchema = z.string().min(1).max(128).regex(/^[a-z0-9-]+$/);

export const routeConfigSchema = z.strictObject({
  name: routeNameSchema,
  method: z.enum(gatewayMethods),
  upstreamUrl: z.string().min(1).max(2048),
  requiredScopes: scopeListSchema,
  timeoutMs: z.number().int().min(100).max(15_000).default(5000),
  maxRequestBytes: z.number().int().min(0).max(4 * 1024 * 1024).default(262_144),
  maxResponseBytes: z.number().int().min(0).max(8 * 1024 * 1024).default(1_048_576),
});

export type RouteConfig = z.input<typeof routeConfigSchema>;
