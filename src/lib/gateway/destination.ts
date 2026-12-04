import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

const deniedV4 = new BlockList();
const deniedV6 = new BlockList();
const globalV6 = new BlockList();

for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
  ['168.63.129.16', 32],
] as const) deniedV4.addSubnet(address, bits, 'ipv4');

globalV6.addSubnet('2000::', 3, 'ipv6');
for (const [address, bits] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) deniedV6.addSubnet(address, bits, 'ipv6');

export class UnsafeDestination extends Error {}

export function isPublicAddress(address: string, family: number) {
  if (address.includes('%') || isIP(address) !== family) return false;
  if (family === 4) return !deniedV4.check(address, 'ipv4');
  return family === 6 && globalV6.check(address, 'ipv6') && !deniedV6.check(address, 'ipv6');
}

function projectHosts(project: string): string[] {
  try {
    const config: unknown = JSON.parse(process.env.RELAY_GATEWAY_ALLOWED_HOSTS ?? '{}');
    if (!config || typeof config !== 'object' || Array.isArray(config) || !Object.hasOwn(config, project)) {
      return [];
    }
    const hosts: unknown = (config as Record<string, unknown>)[project];
    return Array.isArray(hosts) && hosts.every((host) => typeof host === 'string')
      ? hosts.map((host: string) => host.trim().toLowerCase())
      : [];
  } catch {
    return [];
  }
}

export function upstreamUrl(value: string, project: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UnsafeDestination();
  }

  const validHostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (/[^\x21-\x7e]|\\/.test(value) || !value.startsWith('https://')
    || url.protocol !== 'https:' || url.port || url.username || url.password
    || value.includes('@') || value.includes('?') || value.includes('#')
    || !validHostname.test(url.hostname) || isIP(url.hostname) || url.hostname.length > 253
    || /(?:^|\.)(?:localhost|local|internal|home\.arpa)$/.test(url.hostname)
    || !projectHosts(project).includes(url.hostname)) {
    throw new UnsafeDestination();
  }
  return url;
}

export interface PinnedAddress {
  address: string;
  family: 4 | 6;
}

export async function resolveDestination(
  host: string,
  resolve: (host: string) => Promise<{ address: string; family: number }[]> =
    (name) => lookup(name, { all: true, verbatim: true }),
): Promise<PinnedAddress> {
  const records = await resolve(host);
  if (!records.length || records.some(({ address, family }) => !isPublicAddress(address, family))) {
    throw new UnsafeDestination();
  }
  const { address, family } = records[0];
  return { address, family: family as 4 | 6 };
}
