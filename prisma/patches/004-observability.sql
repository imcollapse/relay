BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "UsageLog" ADD COLUMN "gatewayError" TEXT;

CREATE TABLE "GatewayRejection" (
    "apiKeyId" TEXT NOT NULL REFERENCES "ApiKey"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "route" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "count" BIGINT NOT NULL,
    PRIMARY KEY ("apiKeyId", "windowStart", "route", "method")
);
CREATE INDEX "GatewayRejection_windowStart_idx" ON "GatewayRejection" ("windowStart");

CREATE TABLE "AlertPolicy" (
    "projectId" TEXT PRIMARY KEY REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "upstreamFailures" INTEGER NOT NULL DEFAULT 0,
    "timeouts" INTEGER NOT NULL DEFAULT 0,
    "rateLimited" INTEGER NOT NULL DEFAULT 0,
    "cooldownMinutes" INTEGER NOT NULL DEFAULT 60,
    "evaluatedAt" TIMESTAMP(3)
);

CREATE TABLE "GatewayAlert" (
    "projectId" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "kind" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "observed" BIGINT NOT NULL,
    "threshold" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("projectId", "kind", "windowStart")
);
CREATE INDEX "GatewayAlert_projectId_createdAt_idx" ON "GatewayAlert" ("projectId", "createdAt");
CREATE INDEX "GatewayAlert_createdAt_idx" ON "GatewayAlert" ("createdAt");
COMMIT;
