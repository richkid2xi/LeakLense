-- CreateTable
CREATE TABLE IF NOT EXISTS "badges" (
    "id" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "displayMode" TEXT NOT NULL DEFAULT 'neutral',
    "style" TEXT NOT NULL DEFAULT 'light',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rotatedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "badges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "badges_domainId_key" ON "badges"("domainId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "badges_publicId_key" ON "badges"("publicId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "badges_publicId_idx" ON "badges"("publicId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "badges_domainId_idx" ON "badges"("domainId");

-- AddForeignKey
ALTER TABLE "badges" ADD CONSTRAINT "badges_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "domains"("id") ON DELETE CASCADE ON UPDATE CASCADE;

