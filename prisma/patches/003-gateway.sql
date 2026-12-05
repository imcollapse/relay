BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE "GatewayRoute" (
    "id" TEXT PRIMARY KEY,
    "projectId" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "name" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "upstreamUrl" TEXT NOT NULL,
    "requiredScopes" TEXT NOT NULL DEFAULT '',
    "timeoutMs" INTEGER NOT NULL DEFAULT 5000,
    "maxRequestBytes" INTEGER NOT NULL DEFAULT 262144,
    "maxResponseBytes" INTEGER NOT NULL DEFAULT 1048576
);

CREATE UNIQUE INDEX "GatewayRoute_projectId_name_method_key"
    ON "GatewayRoute" ("projectId", "name", "method");

CREATE TABLE "GatewayQuota" (
    "apiKeyId" TEXT PRIMARY KEY REFERENCES "ApiKey"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL
);

ALTER TABLE "UsageLog" ADD COLUMN "gateway" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "UsageLog_gateway_createdAt_idx" ON "UsageLog" ("gateway", "createdAt");
COMMIT;
