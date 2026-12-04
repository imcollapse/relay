import { request as httpsRequest, type RequestOptions } from 'node:https';
import type { IncomingHttpHeaders } from 'node:http';
import type { PinnedAddress } from './destination';

export class TransportError extends Error {
  constructor(readonly code: 'RESPONSE_TOO_LARGE' | 'UPSTREAM_REDIRECT' | 'UPSTREAM_ENCODING') {
    super(code);
  }
}

interface ForwardOptions {
  url: URL;
  destination: PinnedAddress;
  method: string;
  headers: Record<string, string>;
  body: Uint8Array | undefined;
  maxResponseBytes: number;
  signal: AbortSignal;
}

export interface UpstreamResponse {
  status: number;
  headers: IncomingHttpHeaders;
  body: Uint8Array<ArrayBuffer> | null;
}

export function forwardHttps(options: ForwardOptions): Promise<UpstreamResponse> {
  return new Promise((resolve, reject) => {
    const { url, destination, method, headers, body, maxResponseBytes, signal } = options;
    const requestOptions: RequestOptions & { autoSelectFamily: false } = {
      hostname: url.hostname,
      servername: url.hostname,
      port: 443,
      method,
      path: url.pathname + url.search,
      headers,
      family: destination.family,
      autoSelectFamily: false,
      lookup: (_host, _options, done) => done(null, destination.address, destination.family),
      agent: false,
      rejectUnauthorized: true,
      maxHeaderSize: 16_384,
      signal,
    };
    const upstream = httpsRequest(requestOptions, (response) => {
      response.on('error', reject);
      const status = response.statusCode ?? 502;
      if (status >= 300 && status < 400 && status !== 304) {
        reject(new TransportError('UPSTREAM_REDIRECT'));
        response.destroy();
        return;
      }
      if (method === 'HEAD' || status === 204 || status === 205 || status === 304) {
        resolve({ status, headers: response.headers, body: null });
        response.destroy();
        return;
      }
      const encoding = response.headers['content-encoding'];
      if (encoding && encoding !== 'identity') {
        reject(new TransportError('UPSTREAM_ENCODING'));
        response.destroy();
        return;
      }
      if (Number(response.headers['content-length']) > maxResponseBytes) {
        reject(new TransportError('RESPONSE_TOO_LARGE'));
        response.destroy();
        return;
      }

      const chunks: Buffer[] = [];
      let bytes = 0;
      response.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > maxResponseBytes) {
          reject(new TransportError('RESPONSE_TOO_LARGE'));
          response.destroy();
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => resolve({
        status, headers: response.headers, body: Uint8Array.from(Buffer.concat(chunks, bytes)),
      }));
    });
    upstream.on('error', reject);
    upstream.on('upgrade', (_response, socket) => {
      socket.destroy();
      reject(new Error('Upstream upgrade unsupported'));
    });
    upstream.end(body);
  });
}
