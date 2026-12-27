import prisma from '../prisma.js';

let ready = false;

/**
 * Idempotent boot DDL for Students, Classes & Tuition Installments tables
 * and the StudentPassenger.studentId sync link.
 */
export async function ensureStudentsSchema(): Promise<void> {
  if (ready) return;
  const statements = [
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StudentStatus') THEN
        CREATE TYPE "StudentStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'GRADUATED');
      END IF;
    END $$`,
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'InstallmentStatus') THEN
        CREATE TYPE "InstallmentStatus" AS ENUM ('PENDING', 'PARTIAL', 'PAID', 'OVERDUE');
      END IF;
    END $$`,
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'StudentPaymentMethod') THEN
        CREATE TYPE "StudentPaymentMethod" AS ENUM ('CASH', 'CARD', 'TRANSFER');
      END IF;
    END $$`,
    `CREATE TABLE IF NOT EXISTS "SchoolClass" (
      "id" TEXT NOT NULL,
      "tenantId" TEXT NOT NULL DEFAULT 'default',
      "name" TEXT NOT NULL,
      "section" TEXT NOT NULL DEFAULT 'A',
      "academicYear" TEXT NOT NULL,
      "capacity" INTEGER NOT NULL DEFAULT 30,
      "homeroomTeacher" TEXT,
      "isActive" BOOLEAN NOT NULL DEFAULT true,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "SchoolClass_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE INDEX IF NOT EXISTS "SchoolClass_tenantId_academicYear_idx" ON "SchoolClass"("tenantId", "academicYear")`,
    `CREATE TABLE IF NOT EXISTS "Student" (
      "id" TEXT NOT NULL,
      "tenantId" TEXT NOT NULL DEFAULT 'default',
      "studentCode" TEXT,
      "fullName" TEXT NOT NULL,
      "classId" TEXT NOT NULL,
      "guardianName" TEXT NOT NULL,
      "guardianPhone" TEXT NOT NULL,
      "secondaryPhone" TEXT,
      "address" TEXT,
      "status" "StudentStatus" NOT NULL DEFAULT 'ACTIVE',
      "notes" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "Student_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "Student_classId_fkey" FOREIGN KEY ("classId") REFERENCES "SchoolClass"("id") ON DELETE RESTRICT ON UPDATE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS "Student_tenantId_classId_idx" ON "Student"("tenantId", "classId")`,
    `CREATE INDEX IF NOT EXISTS "Student_tenantId_status_idx" ON "Student"("tenantId", "status")`,
    `ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "biometricEnrollId" TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "Student_biometricEnrollId_key" ON "Student"("biometricEnrollId")`,
    `ALTER TABLE "StudentPassenger" ADD COLUMN IF NOT EXISTS "studentId" TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "StudentPassenger_studentId_key" ON "StudentPassenger"("studentId")`,
    `DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'StudentPassenger_studentId_fkey'
      ) THEN
        ALTER TABLE "StudentPassenger"
          ADD CONSTRAINT "StudentPassenger_studentId_fkey"
          FOREIGN KEY ("studentId") REFERENCES "Student"("id")
          ON DELETE SET NULL ON UPDATE CASCADE;
      END IF;
    END $$`,
    `CREATE TABLE IF NOT EXISTS "StudentFeePlan" (
      "id" TEXT NOT NULL,
      "tenantId" TEXT NOT NULL DEFAULT 'default',
      "studentId" TEXT NOT NULL,
      "academicYear" TEXT NOT NULL,
      "tuitionAmount" DOUBLE PRECISION NOT NULL,
      "transportFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "discountAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "netTotal" DOUBLE PRECISION NOT NULL,
      "notes" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "StudentFeePlan_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "StudentFeePlan_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "StudentFeePlan_tenantId_studentId_academicYear_key" ON "StudentFeePlan"("tenantId", "studentId", "academicYear")`,
    `CREATE INDEX IF NOT EXISTS "StudentFeePlan_tenantId_studentId_idx" ON "StudentFeePlan"("tenantId", "studentId")`,
    `CREATE TABLE IF NOT EXISTS "StudentInstallment" (
      "id" TEXT NOT NULL,
      "tenantId" TEXT NOT NULL DEFAULT 'default',
      "feePlanId" TEXT NOT NULL,
      "studentId" TEXT NOT NULL,
      "installmentNumber" INTEGER NOT NULL,
      "title" TEXT NOT NULL,
      "dueDate" TIMESTAMP(3) NOT NULL,
      "amount" DOUBLE PRECISION NOT NULL,
      "paidAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "status" "InstallmentStatus" NOT NULL DEFAULT 'PENDING',
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "StudentInstallment_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "StudentInstallment_feePlanId_fkey" FOREIGN KEY ("feePlanId") REFERENCES "StudentFeePlan"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT "StudentInstallment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS "StudentInstallment_tenantId_studentId_status_idx" ON "StudentInstallment"("tenantId", "studentId", "status")`,
    `CREATE INDEX IF NOT EXISTS "StudentInstallment_tenantId_dueDate_status_idx" ON "StudentInstallment"("tenantId", "dueDate", "status")`,
    `CREATE TABLE IF NOT EXISTS "StudentPayment" (
      "id" TEXT NOT NULL,
      "tenantId" TEXT NOT NULL DEFAULT 'default',
      "installmentId" TEXT NOT NULL,
      "studentId" TEXT NOT NULL,
      "amount" DOUBLE PRECISION NOT NULL,
      "paymentMethod" "StudentPaymentMethod" NOT NULL DEFAULT 'CASH',
      "receiptNumber" TEXT,
      "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "recordedByUserId" TEXT,
      "notes" TEXT,
      CONSTRAINT "StudentPayment_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "StudentPayment_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "StudentInstallment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT "StudentPayment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS "StudentPayment_tenantId_studentId_paidAt_idx" ON "StudentPayment"("tenantId", "studentId", "paidAt")`,
    `CREATE INDEX IF NOT EXISTS "StudentPayment_tenantId_installmentId_idx" ON "StudentPayment"("tenantId", "installmentId")`,
    `CREATE TABLE IF NOT EXISTS "StudentAttendanceRecord" (
      "id" TEXT NOT NULL,
      "tenantId" TEXT NOT NULL DEFAULT 'default',
      "studentId" TEXT NOT NULL,
      "date" DATE NOT NULL,
      "checkIn" TIMESTAMP(3),
      "checkOut" TIMESTAMP(3),
      "status" TEXT NOT NULL DEFAULT 'PRESENT',
      "notes" TEXT,
      "recordedByUserId" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "StudentAttendanceRecord_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "StudentAttendanceRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "StudentAttendanceRecord_studentId_date_key" ON "StudentAttendanceRecord"("studentId", "date")`,
    `CREATE INDEX IF NOT EXISTS "StudentAttendanceRecord_tenantId_date_idx" ON "StudentAttendanceRecord"("tenantId", "date")`,
    `CREATE INDEX IF NOT EXISTS "StudentAttendanceRecord_studentId_date_idx" ON "StudentAttendanceRecord"("studentId", "date")`,
    `CREATE TABLE IF NOT EXISTS "ParentPushSubscription" (
      "id" TEXT NOT NULL,
      "guardianPhone" TEXT NOT NULL,
      "endpoint" TEXT NOT NULL,
      "p256dh" TEXT NOT NULL,
      "auth" TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "ParentPushSubscription_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "ParentPushSubscription_endpoint_key" ON "ParentPushSubscription"("endpoint")`,
    `CREATE INDEX IF NOT EXISTS "ParentPushSubscription_guardianPhone_idx" ON "ParentPushSubscription"("guardianPhone")`,
    `ALTER TABLE "TransportBoardingLog" ADD COLUMN IF NOT EXISTS "lat" DOUBLE PRECISION`,
    `ALTER TABLE "TransportBoardingLog" ADD COLUMN IF NOT EXISTS "lng" DOUBLE PRECISION`,
    `ALTER TABLE "TransportBoardingLog" ADD COLUMN IF NOT EXISTS "boardedLat" DOUBLE PRECISION`,
    `ALTER TABLE "TransportBoardingLog" ADD COLUMN IF NOT EXISTS "boardedLng" DOUBLE PRECISION`,
    `ALTER TABLE "TransportBoardingLog" ADD COLUMN IF NOT EXISTS "boardedAt" TIMESTAMP(3)`,
  ];

  for (const sql of statements) {
    try {
      await prisma.$executeRawUnsafe(sql);
    } catch (err) {
      console.warn('ensureStudentsSchema:', err);
    }
  }

  await backfillLegacyPassengersToStudents();
  await backfillMissingStudentCodes();
  ready = true;
}

/**
 * Generates a short 5-digit numeric code (10000–99999) unique within Student.studentCode.
 */
export async function generateUniqueStudentCode(): Promise<string> {
  const existing = await prisma.student.findMany({
    where: { studentCode: { not: null } },
    select: { studentCode: true },
  });
  const used = new Set(existing.map((s) => (s.studentCode || '').trim()).filter(Boolean));
  for (let i = 0; i < 200; i++) {
    const candidate = String(10000 + Math.floor(Math.random() * 90000));
    if (!used.has(candidate)) return candidate;
  }
  return String(Date.now()).slice(-6);
}

async function backfillMissingStudentCodes(): Promise<number> {
  try {
    const missing = await prisma.student.findMany({
      where: {
        OR: [{ studentCode: null }, { studentCode: '' }],
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    if (missing.length === 0) return 0;

    const existing = await prisma.student.findMany({
      where: { studentCode: { not: null } },
      select: { studentCode: true },
    });
    const used = new Set(existing.map((s) => (s.studentCode || '').trim()).filter(Boolean));

    let count = 0;
    for (const s of missing) {
      let code = '';
      for (let i = 0; i < 200; i++) {
        const candidate = String(10000 + Math.floor(Math.random() * 90000));
        if (!used.has(candidate)) {
          code = candidate;
          used.add(candidate);
          break;
        }
      }
      if (!code) code = String(100000 + count);
      await prisma.student.update({
        where: { id: s.id },
        data: { studentCode: code },
      });
      count++;
    }
    if (count > 0) {
      console.log(`✅ Backfilled studentCode for ${count} student(s).`);
    }
    return count;
  } catch (err) {
    console.warn('backfillMissingStudentCodes:', err);
    return 0;
  }
}

/**
 * Idempotent startup sync: ensures every legacy StudentPassenger row with
 * `studentId IS NULL` is linked to a matching Student record so `/students`
 * and `/school-transport` never drift out of sync.
 */
export async function backfillLegacyPassengersToStudents(): Promise<number> {
  try {
    const unlinked = await prisma.studentPassenger.findMany({
      where: { studentId: null },
      orderBy: { createdAt: 'asc' },
    });

    if (unlinked.length === 0) return 0;

    let defaultClass = await prisma.schoolClass.findFirst({
      where: { tenantId: 'default' },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
    });

    if (!defaultClass) {
      defaultClass = await prisma.schoolClass.create({
        data: {
          tenantId: 'default',
          name: 'پۆلی گشتی',
          section: 'A',
          academicYear: '2026-2027',
          capacity: 100,
          isActive: true,
        },
      });
    }

    let linkedCount = 0;

    for (const passenger of unlinked) {
      try {
        const cleanName = (passenger.studentName || '').trim();
        if (!cleanName) continue;

        const cleanGuardianName = (passenger.guardianName || '').trim() || '—';
        const cleanGuardianPhone = (passenger.guardianPhone || '').trim() || '—';

        // Reuse an existing unlinked Student with the exact same name if present
        let student = await prisma.student.findFirst({
          where: {
            tenantId: 'default',
            fullName: { equals: cleanName, mode: 'insensitive' },
            transportPassenger: { is: null },
          },
          orderBy: { createdAt: 'asc' },
        });

        if (!student) {
          student = await prisma.student.create({
            data: {
              tenantId: 'default',
              fullName: cleanName,
              classId: defaultClass.id,
              guardianName: cleanGuardianName,
              guardianPhone: cleanGuardianPhone,
              status: passenger.isActive ? 'ACTIVE' : 'INACTIVE',
              notes: 'گواستراوەتەوە لە لیستی پاسی مەکتەب',
            },
          });
        }

        await prisma.studentPassenger.update({
          where: { id: passenger.id },
          data: { studentId: student.id },
        });
        linkedCount++;
      } catch (rowErr) {
        console.warn(`backfillLegacyPassengersToStudents failed for passenger ${passenger.id}:`, rowErr);
      }
    }

    if (linkedCount > 0) {
      console.log(`✅ Backfilled ${linkedCount} legacy bus passenger(s) into Student table.`);
    }
    return linkedCount;
  } catch (err) {
    console.warn('backfillLegacyPassengersToStudents:', err);
    return 0;
  }
}
