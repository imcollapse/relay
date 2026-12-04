export const validationPath = '/api/v1/validate';
export const validationErrorStatus = {
  INVALID_REQUEST: 400,
  SERVICE_UNAUTHORIZED: 401,
  ACCESS_DENIED: 403,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  SERVICE_UNAVAILABLE: 503,
} as const;

export type ValidationError = keyof typeof validationErrorStatus;
export type ValidationInput = { apiKey: string; requiredScopes: string[] };
export type ValidationIdentity = { keyId: string; projectId: string };
export type ValidationResponse =
  | { ok: true; data: ValidationIdentity }
  | { ok: false; error: { code: ValidationError } };
