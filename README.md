# APIVault

**Open-source API key management.** Generate, revoke, and monitor API keys across all your projects — with per-key usage logs and configurable rate limits.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[**Live Demo →**](https://apivault.spencerstiles.com) | [**Hosted ($15/mo) →**](https://cal.com/spencerstiles)

---

## Quick Start

```bash
git clone https://github.com/imcollapse/relay
cd relay
cp .env.example .env
# Fill in the values below before starting the app.
pnpm install
pnpm db:generate
pnpm db:push
pnpm dev
```

## Authentication configuration

- `DATABASE_URL` points to a PostgreSQL database with the Prisma schema initialized.
- `NEXTAUTH_SECRET` is a stable secret generated with `openssl rand -base64 32`.
- `NEXTAUTH_URL` is the browser-facing app origin. Use HTTPS in production so NextAuth uses secure cookies.
- `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` come from a GitHub OAuth App. Set its authorization callback URL to `${NEXTAUTH_URL}/api/auth/callback/github`, substituting the configured origin.

GitHub sign-in is enabled when both OAuth credentials are configured. NextAuth uses database-backed sessions. Signing out clears the browser session cookie and removes the session from PostgreSQL.

## Features

- **Project Organization** — Group API keys by project for clean separation
- **Secure Key Generation** — Cryptographically random keys, stored as SHA-256 hashes (full key shown only on creation)
- **Instant Revocation** — Revoke keys with a timestamped audit trail
- **Usage Monitoring** — Per-key logs with method, endpoint, status, and latency
- **Rate Limit Settings** — Store a per-key request limit for future enforcement at an API boundary
- **Stats Dashboard** — Project count, total keys, active keys, request volume

## API validation

Project owners can issue validation-service credentials for application servers.
The versioned API validates customer keys and checks scopes within the issuing
project. See the [integration guide](docs/api-validation.md) for setup, examples,
and the additive database upgrade.

Usage simulation is available in development. Validation does not ingest request
logs or enforce stored limits. The existing process-local rate limiter has no callers.

## Use Case

Ideal for teams building internal APIs or platforms where you need to issue and manage API credentials per customer or service.

## Tech Stack

Next.js 14 · TypeScript · NextAuth · Prisma · PostgreSQL · Tailwind CSS

## Hosted Version

Managed version with team accounts, PostgreSQL, and SSO. **$15/mo.** [Sign up →](https://cal.com/spencerstiles)

## License

MIT
