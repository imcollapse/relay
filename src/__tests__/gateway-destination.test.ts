import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPublicAddress, resolveDestination, UnsafeDestination, upstreamUrl } from '@/lib/gateway/destination';

afterEach(() => vi.unstubAllEnvs());

describe('gateway outbound destinations', () => {
  it.each([
    ['0.0.0.0', 4], ['127.0.0.1', 4], ['10.0.0.1', 4], ['100.100.100.200', 4],
    ['169.254.169.254', 4], ['168.63.129.16', 4], ['192.168.0.1', 4], ['192.0.0.9', 4],
    ['192.0.2.1', 4], ['172.31.255.255', 4], ['198.19.0.1', 4], ['239.1.1.1', 4],
    ['255.255.255.255', 4], ['::1', 6], ['::', 6], ['::ffff:127.0.0.1', 6], ['::ffff:8.8.8.8', 6],
    ['64:ff9b::8.8.8.8', 6], ['fd00:ec2::254', 6], ['fe80::1', 6], ['ff02::1', 6],
    ['2001:db8::1', 6], ['2001:0::1', 6], ['2002:7f00:1::', 6], ['3fff::1', 6], ['8.8.8.8', 6],
  ] as const)('rejects the non-global or inconsistent address %s', (address, family) => {
    expect(isPublicAddress(address, family)).toBe(false);
  });

  it('allows public IPv4 and IPv6 and rejects an entire mixed DNS answer', async () => {
    const v4 = { address: '8.8.8.8', family: 4 };
    const v6 = { address: '2606:4700:4700::1111', family: 6 };
    await expect(resolveDestination('api.example.com', async () => [v4, v6])).resolves.toEqual(v4);
    await expect(resolveDestination('api.example.com', async () => [v6])).resolves.toEqual(v6);
    await expect(resolveDestination('api.example.com', async () => [v4, { address: '::1', family: 6 }]))
      .rejects.toBeInstanceOf(UnsafeDestination);
    await expect(resolveDestination('api.example.com', async () => [])).rejects.toBeInstanceOf(UnsafeDestination);
  });

  it('requires an exact deployment-allowlisted HTTPS hostname and a fixed path', () => {
    vi.stubEnv('RELAY_GATEWAY_ALLOWED_HOSTS', '{"project":["api.example.com","localhost","metadata.google.internal"],"other":["other.example.com"]}');
    expect(upstreamUrl('https://api.example.com/v1/items', 'project').pathname).toBe('/v1/items');
    for (const value of [
      'http://api.example.com/', 'https://api.example.com:8443/', 'https://api.example.com.evil.example/',
      'https://localhost/', 'https://metadata.google.internal/', 'https://127.1/', 'https://[::1]/',
      'https://api.example.com@evil.example/', 'https://secret@api.example.com/', 'https://api.example.com/?x=1',
      'https://api.example.com/#x', 'https://api.example.com./', 'https://api.example.com\\@evil.example',
    ]) expect(() => upstreamUrl(value, 'project')).toThrow(UnsafeDestination);
    expect(() => upstreamUrl('https://api.example.com/', 'other')).toThrow(UnsafeDestination);
    vi.stubEnv('RELAY_GATEWAY_ALLOWED_HOSTS', '{broken');
    expect(() => upstreamUrl('https://api.example.com/', 'project')).toThrow(UnsafeDestination);
  });
});
