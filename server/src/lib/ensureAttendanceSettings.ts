import prisma from '../prisma.js';

let ready = false;

/** Idempotent: add automation rule columns if this database predates the schema. */
export async function ensureAttendanceSettingColumns(): Promise<void> {
  if (ready) return;
  const statements = [
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "lateDeductionsEnabled" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "earlyLeavePenaltiesEnabled" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "fridayRestDayExclusion" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "allowedBreakMinutes" INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "deductExcessBreakOnly" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "Attendance" ADD COLUMN IF NOT EXISTS "excessBreakMinutes" INTEGER NOT NULL DEFAULT 0`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "Attendance_employeeId_date_key" ON "Attendance"("employeeId", "date")`,
    `ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "biometricEnrollId" TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "Employee_biometricEnrollId_key" ON "Employee"("biometricEnrollId")`,
    `CREATE TABLE IF NOT EXISTS "BiometricDevice" (
      "id" TEXT NOT NULL,
      "serialNumber" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "location" TEXT,
      "isActive" BOOLEAN NOT NULL DEFAULT true,
      "lastSeenAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "BiometricDevice_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "BiometricDevice_serialNumber_key" ON "BiometricDevice"("serialNumber")`,
    `CREATE TABLE IF NOT EXISTS "BiometricRawPunch" (
      "id" TEXT NOT NULL,
      "deviceSn" TEXT NOT NULL,
      "enrollId" TEXT NOT NULL,
      "punchTime" TIMESTAMP(3) NOT NULL,
      "inOutState" INTEGER,
      "verifyMode" INTEGER,
      "processed" BOOLEAN NOT NULL DEFAULT false,
      "employeeId" TEXT,
      "error" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "BiometricRawPunch_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "BiometricRawPunch_deviceSn_enrollId_punchTime_key" ON "BiometricRawPunch"("deviceSn", "enrollId", "punchTime")`,
    `CREATE INDEX IF NOT EXISTS "BiometricRawPunch_deviceSn_createdAt_idx" ON "BiometricRawPunch"("deviceSn", "createdAt")`,
    `ALTER TABLE "AttendanceSetting" ALTER COLUMN "autoCheckOut" SET DEFAULT true`,
    `ALTER TABLE "AttendanceSetting" ALTER COLUMN "autoCheckOutHours" SET DEFAULT 1`,
    `UPDATE "AttendanceSetting" SET "autoCheckOutHours" = 1 WHERE "autoCheckOutHours" = 12`,
    `UPDATE "AttendanceSetting" SET "autoCheckOut" = true WHERE "autoCheckOut" IS NULL`,
  ];
  for (const sql of statements) {
    try {
      await prisma.$executeRawUnsafe(sql);
    } catch (err) {
      console.warn('ensureAttendanceSettingColumns:', err);
    }
  }
  ready = true;
}
