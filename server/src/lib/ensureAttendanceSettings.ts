import prisma from '../prisma.js';

let ready = false;

/** Idempotent: add automation rule columns if this database predates the schema. */
export async function ensureAttendanceSettingColumns(): Promise<void> {
  if (ready) return;
  const statements = [
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "lateDeductionsEnabled" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "earlyLeavePenaltiesEnabled" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "fridayRestDayExclusion" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "allowedBreakMinutes" INTEGER NOT NULL DEFAULT 60`,
    `ALTER TABLE "AttendanceSetting" ALTER COLUMN "allowedBreakMinutes" SET DEFAULT 60`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "deductExcessBreakOnly" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "payrollCycleMode" TEXT NOT NULL DEFAULT 'CALENDAR'`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "payrollCycleStartDay" INTEGER NOT NULL DEFAULT 1`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "payrollCycleEndDay" INTEGER NOT NULL DEFAULT 31`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "graceMode" TEXT NOT NULL DEFAULT 'CLIFF'`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "multiPunchMode" TEXT NOT NULL DEFAULT 'FIRST_LAST_WITH_BREAKS'`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "missingCheckoutPolicy" TEXT NOT NULL DEFAULT 'AUTO_CLOSE_NO_PENALTY'`,
    `ALTER TABLE "AttendanceSetting" ADD COLUMN IF NOT EXISTS "overtimeMode" TEXT NOT NULL DEFAULT 'APPROVAL_ONLY'`,
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'OvertimeRequestStatus') THEN
        CREATE TYPE "OvertimeRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
      END IF;
    END $$`,
    `CREATE TABLE IF NOT EXISTS "OvertimeRequest" (
      "id" TEXT NOT NULL,
      "employeeId" TEXT NOT NULL,
      "date" DATE NOT NULL,
      "hours" DOUBLE PRECISION NOT NULL,
      "rateMultiplier" DOUBLE PRECISION NOT NULL DEFAULT 1.5,
      "reason" TEXT,
      "status" "OvertimeRequestStatus" NOT NULL DEFAULT 'PENDING',
      "requestedById" TEXT NOT NULL,
      "approvedById" TEXT,
      "approvedAt" TIMESTAMP(3),
      "rejectionNote" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "OvertimeRequest_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "OvertimeRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT "OvertimeRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT "OvertimeRequest_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS "OvertimeRequest_employeeId_date_idx" ON "OvertimeRequest"("employeeId", "date")`,
    `CREATE INDEX IF NOT EXISTS "OvertimeRequest_status_date_idx" ON "OvertimeRequest"("status", "date")`,
    `ALTER TABLE "Attendance" ADD COLUMN IF NOT EXISTS "excessBreakMinutes" INTEGER NOT NULL DEFAULT 0`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "Attendance_employeeId_date_key" ON "Attendance"("employeeId", "date")`,
    `ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "biometricEnrollId" TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "Employee_biometricEnrollId_key" ON "Employee"("biometricEnrollId")`,
    `CREATE TABLE IF NOT EXISTS "BiometricDevice" (
      "id" TEXT NOT NULL,
      "serialNumber" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "location" TEXT,
      "ipAddress" TEXT,
      "isActive" BOOLEAN NOT NULL DEFAULT true,
      "lastSeenAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "BiometricDevice_pkey" PRIMARY KEY ("id")
    )`,
    `ALTER TABLE "BiometricDevice" ADD COLUMN IF NOT EXISTS "ipAddress" TEXT`,
    `ALTER TABLE "BiometricDevice" ADD COLUMN IF NOT EXISTS "area" TEXT`,
    `ALTER TABLE "BiometricDevice" ADD COLUMN IF NOT EXISTS "timezone" INTEGER NOT NULL DEFAULT 3`,
    `ALTER TABLE "BiometricDevice" ADD COLUMN IF NOT EXISTS "firmwareVersion" TEXT`,
    `ALTER TABLE "BiometricDevice" ADD COLUMN IF NOT EXISTS "fpQty" INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE "BiometricDevice" ADD COLUMN IF NOT EXISTS "faceQty" INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE "BiometricDevice" ADD COLUMN IF NOT EXISTS "palmQty" INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE "BiometricDevice" ADD COLUMN IF NOT EXISTS "transactionQty" INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE "BiometricDevice" ADD COLUMN IF NOT EXISTS "isEnrollmentStation" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "BiometricDevice" ADD COLUMN IF NOT EXISTS "autoSyncBiometrics" BOOLEAN NOT NULL DEFAULT true`,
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
    `ALTER TABLE "BiometricRawPunch" ADD COLUMN IF NOT EXISTS "studentId" TEXT`,
    `CREATE INDEX IF NOT EXISTS "BiometricRawPunch_studentId_idx" ON "BiometricRawPunch"("studentId")`,
    `DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'Student') THEN
        ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "biometricEnrollId" TEXT;
        CREATE UNIQUE INDEX IF NOT EXISTS "Student_biometricEnrollId_key" ON "Student"("biometricEnrollId");
      END IF;
    END $$`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "BiometricRawPunch_deviceSn_enrollId_punchTime_key" ON "BiometricRawPunch"("deviceSn", "enrollId", "punchTime")`,
    `CREATE INDEX IF NOT EXISTS "BiometricRawPunch_deviceSn_createdAt_idx" ON "BiometricRawPunch"("deviceSn", "createdAt")`,
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'DeviceCommandStatus') THEN
        CREATE TYPE "DeviceCommandStatus" AS ENUM ('PENDING', 'SENT', 'ACK_OK', 'ACK_ERROR');
      END IF;
    END $$`,
    `CREATE TABLE IF NOT EXISTS "DeviceCommand" (
      "id" TEXT NOT NULL,
      "seq" SERIAL NOT NULL,
      "deviceSn" TEXT NOT NULL,
      "commandType" TEXT NOT NULL,
      "commandText" TEXT NOT NULL,
      "status" "DeviceCommandStatus" NOT NULL DEFAULT 'PENDING',
      "returnCode" INTEGER,
      "rawAck" TEXT,
      "createdByUserId" TEXT,
      "sentAt" TIMESTAMP(3),
      "ackedAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "DeviceCommand_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "DeviceCommand_seq_key" ON "DeviceCommand"("seq")`,
    `CREATE INDEX IF NOT EXISTS "DeviceCommand_deviceSn_status_seq_idx" ON "DeviceCommand"("deviceSn", "status", "seq")`,
    `CREATE TABLE IF NOT EXISTS "EmployeeBiometric" (
      "id" TEXT NOT NULL,
      "enrollId" TEXT NOT NULL,
      "employeeId" TEXT,
      "name" TEXT,
      "privilege" INTEGER NOT NULL DEFAULT 0,
      "password" TEXT,
      "cardNo" TEXT,
      "hasFingerprint" BOOLEAN NOT NULL DEFAULT false,
      "fingerprintCount" INTEGER NOT NULL DEFAULT 0,
      "fingerprintTemplates" JSONB,
      "hasFace" BOOLEAN NOT NULL DEFAULT false,
      "faceTemplate" TEXT,
      "faceMajorVer" TEXT,
      "faceMinorVer" TEXT,
      "faceFormat" TEXT,
      "userPicBase64" TEXT,
      "userPicSize" INTEGER,
      "sourceDeviceSn" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "EmployeeBiometric_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeBiometric_enrollId_key" ON "EmployeeBiometric"("enrollId")`,
    `CREATE INDEX IF NOT EXISTS "EmployeeBiometric_employeeId_idx" ON "EmployeeBiometric"("employeeId")`,
    `ALTER TABLE "EmployeeBiometric" ADD COLUMN IF NOT EXISTS "studentId" TEXT`,
    `CREATE INDEX IF NOT EXISTS "EmployeeBiometric_studentId_idx" ON "EmployeeBiometric"("studentId")`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeBiometric_studentId_unique_idx" ON "EmployeeBiometric"("studentId") WHERE "studentId" IS NOT NULL`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeBiometric_employeeId_unique_idx" ON "EmployeeBiometric"("employeeId") WHERE "employeeId" IS NOT NULL`,
    `ALTER TABLE "EmployeeBiometric" ADD COLUMN IF NOT EXISTS "fpVersion" TEXT`,
    `ALTER TABLE "EmployeeBiometric" ADD COLUMN IF NOT EXISTS "hasPalm" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "EmployeeBiometric" ADD COLUMN IF NOT EXISTS "palmCount" INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE "EmployeeBiometric" ADD COLUMN IF NOT EXISTS "palmTemplate" TEXT`,
    `ALTER TABLE "EmployeeBiometric" ADD COLUMN IF NOT EXISTS "hasVlFace" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "EmployeeBiometric" ADD COLUMN IF NOT EXISTS "vlFaceVersion" TEXT`,
    `ALTER TABLE "EmployeeBiometric" ADD COLUMN IF NOT EXISTS "userPicRegisteredAt" TIMESTAMP(3)`,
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
