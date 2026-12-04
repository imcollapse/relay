import { z } from 'zod';

// Retain compatibility with the scope strings accepted by Phase 1.
export const scopeListSchema = z.array(z.string().trim().min(1).max(100)).max(50);

export function permitsScopes(stored: string, required: readonly string[]) {
  if (stored === '') return required.length === 0;

  try {
    const parsed = scopeListSchema.safeParse(JSON.parse(stored));
    if (!parsed.success) return false;
    const granted = new Set(parsed.data);
    return required.every((scope) => granted.has(scope));
  } catch {
    return false;
  }
}
