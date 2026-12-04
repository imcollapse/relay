-- Apply once to a Phase 1 PostgreSQL schema before deploying Phase 2.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE "ValidationService" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "ValidationService_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ValidationService_projectId_fkey" FOREIGN KEY ("projectId")
        REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ValidationService_hash_key" ON "ValidationService"("hash");
CREATE INDEX "ValidationService_projectId_idx" ON "ValidationService"("projectId");
COMMIT;
