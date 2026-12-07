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
