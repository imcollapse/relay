import {
  validationErrorStatus, validationPath,
  type ValidationError, type ValidationInput, type ValidationResponse,
} from './contract';

export type RelayClientResult = ValidationResponse
  | { ok: false; error: { code: 'RELAY_UNREACHABLE' | 'INVALID_RELAY_RESPONSE' } };

export interface RelayClientOptions {
  origin: string;
  serviceToken: string;
  timeoutMs?: number;
}

/** Use only on trusted application servers. Keep the service token in server-side configuration. */
export function createRelayClient({ origin, serviceToken, timeoutMs = 5000 }: RelayClientOptions) {
  const url = new URL(origin);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
    || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Expected a Relay HTTPS origin or an HTTP loopback origin');
  }
  if (!/^av_svc_[a-f0-9]{64}$/.test(serviceToken)) throw new Error('Invalid Relay service token format');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new Error('Invalid Relay timeout');
  }

  const endpoint = new URL(validationPath, url);
  return {
    async validate(input: ValidationInput): Promise<RelayClientResult> {
      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${serviceToken}` },
          body: JSON.stringify(input),
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        return { ok: false, error: { code: 'RELAY_UNREACHABLE' } };
      }

      try {
        const body = await response.json();
        if (response.status === 200 && body?.ok === true
          && typeof body.data?.keyId === 'string' && body.data.keyId
          && typeof body.data?.projectId === 'string' && body.data.projectId) {
          const { keyId, projectId } = body.data;
          return { ok: true, data: { keyId, projectId } };
        }
        const code: unknown = body?.error?.code;
        if (body?.ok === false && typeof code === 'string'
          && Object.prototype.hasOwnProperty.call(validationErrorStatus, code)
          && validationErrorStatus[code as ValidationError] === response.status) {
          return { ok: false, error: { code: code as ValidationError } };
        }
      } catch {
        // Treat malformed or interrupted responses as a failure to authorize.
      }
      return { ok: false, error: { code: 'INVALID_RELAY_RESPONSE' } };
    },
  };
}
