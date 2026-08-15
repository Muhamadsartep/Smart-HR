-- CreateTable: ProjectSite
-- Stores physical job-site locations used for GPS geofence enforcement.
CREATE TABLE "ProjectSite" (
    "id"        TEXT NOT NULL,
    "tenantId"  TEXT NOT NULL,
    "name"      TEXT NOT NULL,
    "latitude"  DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "radius"    INTEGER NOT NULL,
    "isActive"  BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectSite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectSite_tenantId_idx" ON "ProjectSite"("tenantId");

-- CreateIndex
CREATE INDEX "ProjectSite_tenantId_isActive_idx" ON "ProjectSite"("tenantId", "isActive");

-- AddForeignKey: ProjectSite → Tenant
ALTER TABLE "ProjectSite" ADD CONSTRAINT "ProjectSite_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable: add nullable projectSiteId to Attendance
ALTER TABLE "Attendance" ADD COLUMN IF NOT EXISTS "projectSiteId" TEXT;

-- AddForeignKey: Attendance → ProjectSite
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_projectSiteId_fkey"
    FOREIGN KEY ("projectSiteId") REFERENCES "ProjectSite"("id") ON DELETE SET NULL ON UPDATE CASCADE;
