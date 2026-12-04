import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRelayClient } from '@/lib/integration/relay-client';
import { generateApiKey } from '@/lib/keys';
import { generateServiceToken } from '@/lib/api-engine/service-auth';

const origin = 'https://relay.example.test';
const { token: serviceToken } = generateServiceToken();
const input = { apiKey: generateApiKey().key, requiredScopes: ['widgets:read'] };

afterEach(() => vi.unstubAllGlobals());

describe('Relay integration client', () => {
  it('posts credentials to Relay without following redirects or returning extra fields', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({
      ok: true, data: { keyId: 'key', projectId: 'project', unexpected: 'discard me' },
    }));
    vi.stubGlobal('fetch', fetch);
    await expect(createRelayClient({ origin, serviceToken }).validate(input)).resolves.toEqual({
      ok: true, data: { keyId: 'key', projectId: 'project' },
    });
    expect(fetch).toHaveBeenCalledWith(new URL('/api/v1/validate', origin), expect.objectContaining({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${serviceToken}` },
      cache: 'no-store',
      redirect: 'error',
      body: JSON.stringify(input),
      signal: expect.any(AbortSignal),
    }));
  });

  it('fails closed on transport failure, malformed data and mismatched response status', async () => {
    const fetch = vi.fn()
      .mockRejectedValueOnce(new Error('Network failure'))
      .mockResolvedValueOnce(Response.json({ ok: true, data: { keyId: 'x', projectId: 'y' } }, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ ok: false, error: { code: 'ACCESS_DENIED' } }, { status: 403 }));
    vi.stubGlobal('fetch', fetch);

    const client = createRelayClient({ origin, serviceToken });
    await expect(client.validate(input)).resolves.toEqual({ ok: false, error: { code: 'RELAY_UNREACHABLE' } });
    await expect(client.validate(input)).resolves.toEqual({ ok: false, error: { code: 'INVALID_RELAY_RESPONSE' } });
    await expect(client.validate(input)).resolves.toEqual({ ok: false, error: { code: 'ACCESS_DENIED' } });
  });

  it('requires HTTPS outside loopback and rejects origins with embedded credentials', () => {
    expect(() => createRelayClient({ origin: 'http://relay.example.test', serviceToken })).toThrow('HTTPS origin');
    expect(() => createRelayClient({ origin: 'https://user@relay.example.test', serviceToken })).toThrow('HTTPS origin');
    expect(() => createRelayClient({ origin: 'http://127.0.0.1:3100', serviceToken })).not.toThrow();
  });
});
