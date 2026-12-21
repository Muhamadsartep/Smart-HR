import prisma from '../prisma.js';

export const DEFAULT_ENABLED_FEATURES: string[] = [
  'dashboard',
  'staff',
  'departments',
  'attendance',
  'payroll',
  'compliance',
  'recruitment',
  'leave',
  'reports',
  'orgchart',
  'performance',
  'announcements',
  'accounting',
  'inventory',
  'fleet',
  'school-transport',
];

let ready = false;

/** Idempotent: ensure enabledFeatures & school-transport tables exist on boot. */
export async function ensureSchoolTransportSchema(): Promise<void> {
  if (ready) return;
  const statements = [
    `ALTER TABLE "SystemSettings" ADD COLUMN IF NOT EXISTS "enabledFeatures" TEXT[] NOT NULL DEFAULT ARRAY[${DEFAULT_ENABLED_FEATURES.map(f => `'${f}'`).join(', ')}]::TEXT[]`,
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TransportTripStatus') THEN
        CREATE TYPE "TransportTripStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'CANCELLED');
      END IF;
    END $$`,
    `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'BoardingEventType') THEN
        CREATE TYPE "BoardingEventType" AS ENUM ('BOARDED', 'DROPPED');
      END IF;
    END $$`,
    `CREATE TABLE IF NOT EXISTS "SchoolRoute" (
      "id" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "code" TEXT NOT NULL,
      "vehicleId" TEXT,
      "driverEmployeeId" TEXT,
      "driverName" TEXT,
      "driverPhone" TEXT,
      "isActive" BOOLEAN NOT NULL DEFAULT true,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "SchoolRoute_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "SchoolRoute_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "SchoolRoute_code_key" ON "SchoolRoute"("code")`,
    `CREATE INDEX IF NOT EXISTS "SchoolRoute_vehicleId_idx" ON "SchoolRoute"("vehicleId")`,
    `CREATE INDEX IF NOT EXISTS "SchoolRoute_driverEmployeeId_idx" ON "SchoolRoute"("driverEmployeeId")`,
    `CREATE TABLE IF NOT EXISTS "BusStop" (
      "id" TEXT NOT NULL,
      "routeId" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "latitude" DOUBLE PRECISION NOT NULL,
      "longitude" DOUBLE PRECISION NOT NULL,
      "orderIndex" INTEGER NOT NULL DEFAULT 0,
      "scheduledTime" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "BusStop_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "BusStop_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "SchoolRoute"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS "BusStop_routeId_orderIndex_idx" ON "BusStop"("routeId", "orderIndex")`,
    `CREATE TABLE IF NOT EXISTS "StudentPassenger" (
      "id" TEXT NOT NULL,
      "routeId" TEXT NOT NULL,
      "stopId" TEXT,
      "studentName" TEXT NOT NULL,
      "guardianName" TEXT,
      "guardianPhone" TEXT,
      "isActive" BOOLEAN NOT NULL DEFAULT true,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "StudentPassenger_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "StudentPassenger_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "SchoolRoute"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT "StudentPassenger_stopId_fkey" FOREIGN KEY ("stopId") REFERENCES "BusStop"("id") ON DELETE SET NULL ON UPDATE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS "StudentPassenger_routeId_idx" ON "StudentPassenger"("routeId")`,
    `CREATE INDEX IF NOT EXISTS "StudentPassenger_stopId_idx" ON "StudentPassenger"("stopId")`,
    `CREATE TABLE IF NOT EXISTS "TransportTrip" (
      "id" TEXT NOT NULL,
      "routeId" TEXT,
      "vehicleId" TEXT NOT NULL,
      "driverEmployeeId" TEXT,
      "status" "TransportTripStatus" NOT NULL DEFAULT 'ACTIVE',
      "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "endedAt" TIMESTAMP(3),
      "startLat" DOUBLE PRECISION,
      "startLng" DOUBLE PRECISION,
      "endLat" DOUBLE PRECISION,
      "endLng" DOUBLE PRECISION,
      "distanceKm" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "notes" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "TransportTrip_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "TransportTrip_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "SchoolRoute"("id") ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT "TransportTrip_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS "TransportTrip_vehicleId_status_idx" ON "TransportTrip"("vehicleId", "status")`,
    `CREATE INDEX IF NOT EXISTS "TransportTrip_routeId_startedAt_idx" ON "TransportTrip"("routeId", "startedAt")`,
    `CREATE INDEX IF NOT EXISTS "TransportTrip_driverEmployeeId_startedAt_idx" ON "TransportTrip"("driverEmployeeId", "startedAt")`,
    `CREATE TABLE IF NOT EXISTS "TransportLocationLog" (
      "id" TEXT NOT NULL,
      "tripId" TEXT NOT NULL,
      "vehicleId" TEXT NOT NULL,
      "latitude" DOUBLE PRECISION NOT NULL,
      "longitude" DOUBLE PRECISION NOT NULL,
      "speed" DOUBLE PRECISION,
      "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "TransportLocationLog_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "TransportLocationLog_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "TransportTrip"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS "TransportLocationLog_tripId_recordedAt_idx" ON "TransportLocationLog"("tripId", "recordedAt")`,
    `CREATE TABLE IF NOT EXISTS "TransportBoardingLog" (
      "id" TEXT NOT NULL,
      "tripId" TEXT NOT NULL,
      "studentId" TEXT NOT NULL,
      "eventType" "BoardingEventType" NOT NULL,
      "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "TransportBoardingLog_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "TransportBoardingLog_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "TransportTrip"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT "TransportBoardingLog_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentPassenger"("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS "TransportBoardingLog_tripId_recordedAt_idx" ON "TransportBoardingLog"("tripId", "recordedAt")`,
    `CREATE TABLE IF NOT EXISTS "DriverReward" (
      "id" TEXT NOT NULL,
      "driverEmployeeId" TEXT,
      "driverName" TEXT NOT NULL,
      "tripId" TEXT,
      "amount" DECIMAL(12,2) NOT NULL,
      "reason" TEXT NOT NULL,
      "awardedBy" TEXT,
      "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "DriverReward_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE INDEX IF NOT EXISTS "DriverReward_driverEmployeeId_awardedAt_idx" ON "DriverReward"("driverEmployeeId", "awardedAt")`,
  ];

  for (const sql of statements) {
    try {
      await prisma.$executeRawUnsafe(sql);
    } catch (err) {
      console.warn('ensureSchoolTransportSchema:', err);
    }
  }
  ready = true;
}
