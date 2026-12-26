import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config();

import prisma from '../prisma.js';
import { distanceMetres } from '../lib/haversine.js';
import { BoardingEventType, TransportTripStatus } from '@prisma/client';

const SIM_NOTE = '[SIMULATED_TEST]';

interface SimPoint {
  lat: number;
  lng: number;
  speed: number;
  accuracy: number;
}

// 20 ordered GPS points — wide multi-turn Kalar loop (~4.7 km, 4 sharp turns)
const KALAR_TRIP_POINTS: SimPoint[] = [
  { lat: 34.6180, lng: 45.3200, speed: 18, accuracy: 9 },
  { lat: 34.6200, lng: 45.3185, speed: 32, accuracy: 10 },
  { lat: 34.6220, lng: 45.3170, speed: 38, accuracy: 8 },
  { lat: 34.6240, lng: 45.3155, speed: 42, accuracy: 11 },
  { lat: 34.6260, lng: 45.3142, speed: 26, accuracy: 9 },
  { lat: 34.6275, lng: 45.3162, speed: 29, accuracy: 10 },
  { lat: 34.6290, lng: 45.3183, speed: 36, accuracy: 8 },
  { lat: 34.6305, lng: 45.3204, speed: 41, accuracy: 9 },
  { lat: 34.6320, lng: 45.3225, speed: 30, accuracy: 12 },
  { lat: 34.6322, lng: 45.3252, speed: 45, accuracy: 9 },
  { lat: 34.6323, lng: 45.3280, speed: 48, accuracy: 10 },
  { lat: 34.6322, lng: 45.3308, speed: 24, accuracy: 8 },
  { lat: 34.6300, lng: 45.3310, speed: 34, accuracy: 11 },
  { lat: 34.6278, lng: 45.3312, speed: 39, accuracy: 9 },
  { lat: 34.6256, lng: 45.3310, speed: 22, accuracy: 10 },
  { lat: 34.6246, lng: 45.3286, speed: 35, accuracy: 8 },
  { lat: 34.6236, lng: 45.3262, speed: 37, accuracy: 9 },
  { lat: 34.6226, lng: 45.3238, speed: 31, accuracy: 10 },
  { lat: 34.6218, lng: 45.3215, speed: 20, accuracy: 8 },
  { lat: 34.6210, lng: 45.3195, speed: 10, accuracy: 9 },
];

function parseArgs(argv: string[]) {
  const clean = argv.includes('--clean');
  const live = argv.includes('--live');
  const plateArg = argv.find((a) => a.startsWith('--plate='));
  const plate = plateArg ? plateArg.slice('--plate='.length).trim() : '121212';
  return { clean, live, plate };
}

function calcTotalDistanceKm(points: SimPoint[]): number {
  let totalMeters = 0;
  for (let i = 1; i < points.length; i++) {
    totalMeters += distanceMetres(
      points[i - 1].lat,
      points[i - 1].lng,
      points[i].lat,
      points[i].lng,
    );
  }
  return parseFloat((totalMeters / 1000).toFixed(2));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function resolveTarget(plate: string) {
  let vehicle = await prisma.vehicle.findUnique({
    where: { plateNumber: plate },
    include: {
      schoolRoutes: {
        orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
        include: {
          passengers: { where: { isActive: true }, orderBy: { createdAt: 'asc' } },
        },
      },
    },
  });

  if (!vehicle) {
    console.warn(`⚠️ Vehicle with plate "${plate}" not found. Falling back to first vehicle linked to a SchoolRoute...`);
    const route = await prisma.schoolRoute.findFirst({
      where: { vehicleId: { not: null } },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
      select: { vehicleId: true },
    });
    if (route?.vehicleId) {
      vehicle = await prisma.vehicle.findUnique({
        where: { id: route.vehicleId },
        include: {
          schoolRoutes: {
            orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
            include: {
              passengers: { where: { isActive: true }, orderBy: { createdAt: 'asc' } },
            },
          },
        },
      });
    }
  }

  if (!vehicle) {
    throw new Error('No target vehicle found in database (neither matching plate nor linked to any SchoolRoute).');
  }

  const route = vehicle.schoolRoutes[0] ?? null;
  const students = route?.passengers ?? [];
  return { vehicle, route, students };
}

async function seedSampleBoarding(
  tripId: string,
  students: Array<{ id: string; stopId: string | null }>,
  baseTime: Date,
) {
  if (students.length === 0) return 0;
  for (let i = 0; i < students.length; i++) {
    const s = students[i];
    const eventType: BoardingEventType =
      i % 2 === 0 ? BoardingEventType.BOARDED : BoardingEventType.DROPPED_OFF;
    await prisma.transportBoardingLog.upsert({
      where: { tripId_studentId: { tripId, studentId: s.id } },
      update: {
        eventType,
        busStopId: s.stopId,
        note: SIM_NOTE,
        recordedAt: new Date(baseTime.getTime() + i * 5_000),
      },
      create: {
        tripId,
        studentId: s.id,
        eventType,
        busStopId: s.stopId,
        note: SIM_NOTE,
        recordedAt: new Date(baseTime.getTime() + i * 5_000),
      },
    });
  }
  return students.length;
}

async function runClean() {
  const result = await prisma.transportTrip.deleteMany({
    where: { notes: SIM_NOTE },
  });
  console.log(`🧹 Cleaned ${result.count} simulated trip(s) with notes="${SIM_NOTE}".`);
}

async function runInstant(plate: string) {
  const { vehicle, route, students } = await resolveTarget(plate);
  const now = Date.now();
  const intervalMs = 25_000; // 25 seconds apart (~35–40 km/h)
  const endedAt = new Date(now - 60_000); // ending 1 minute ago
  const startedAt = new Date(endedAt.getTime() - (KALAR_TRIP_POINTS.length - 1) * intervalMs);
  const distanceKm = calcTotalDistanceKm(KALAR_TRIP_POINTS);
  const durationMinutes = Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 60_000));
  const firstPt = KALAR_TRIP_POINTS[0];
  const lastPt = KALAR_TRIP_POINTS[KALAR_TRIP_POINTS.length - 1];

  const trip = await prisma.transportTrip.create({
    data: {
      vehicleId: vehicle.id,
      routeId: route?.id ?? null,
      driverEmployeeId: route?.driverEmployeeId ?? null,
      status: TransportTripStatus.COMPLETED,
      startedAt,
      endedAt,
      startLat: firstPt.lat,
      startLng: firstPt.lng,
      endLat: lastPt.lat,
      endLng: lastPt.lng,
      distanceKm,
      startedVia: 'MANUAL',
      notes: SIM_NOTE,
    },
  });

  // Insert 20 points spaced 25 seconds apart
  await prisma.transportLocationLog.createMany({
    data: KALAR_TRIP_POINTS.map((pt, i) => ({
      tripId: trip.id,
      vehicleId: vehicle.id,
      latitude: pt.lat,
      longitude: pt.lng,
      speed: pt.speed,
      accuracy: pt.accuracy,
      recordedAt: new Date(startedAt.getTime() + i * intervalMs),
    })),
  });

  // Update vehicle's last known position to point 20
  await prisma.vehicle.update({
    where: { id: vehicle.id },
    data: {
      currentLatitude: lastPt.lat,
      currentLongitude: lastPt.lng,
      lastLocationUpdate: endedAt,
    },
  });

  const boardingCount = await seedSampleBoarding(trip.id, students, startedAt);

  console.log('✅ Instant simulated COMPLETED trip created:');
  console.log(`   Trip ID:   ${trip.id}`);
  console.log(`   Vehicle:   ${vehicle.plateNumber} (${vehicle.model})`);
  console.log(`   Route:     ${route ? `${route.name} [${route.code}]` : '—'}`);
  console.log(`   Points:    ${KALAR_TRIP_POINTS.length} (spaced 25s apart)`);
  console.log(`   Distance:  ${distanceKm} km | Duration: ${durationMinutes} min`);
  console.log(`   Students:  ${boardingCount} boarding row(s) seeded`);
  console.log(`   Cleanup:   npm --prefix server run sim:trip -- --clean`);
}

async function runLive(plate: string) {
  const { vehicle, route, students } = await resolveTarget(plate);

  // Close any existing ACTIVE trip on this vehicle first (partial unique index safety)
  const closedPrev = await prisma.transportTrip.updateMany({
    where: { vehicleId: vehicle.id, status: TransportTripStatus.ACTIVE },
    data: { status: TransportTripStatus.COMPLETED, endedAt: new Date() },
  });
  if (closedPrev.count > 0) {
    console.log(`ℹ️ Completed ${closedPrev.count} previous ACTIVE trip(s) on vehicle ${vehicle.plateNumber}.`);
  }

  const startedAt = new Date();
  const firstPt = KALAR_TRIP_POINTS[0];
  const lastPt = KALAR_TRIP_POINTS[KALAR_TRIP_POINTS.length - 1];

  const trip = await prisma.transportTrip.create({
    data: {
      vehicleId: vehicle.id,
      routeId: route?.id ?? null,
      driverEmployeeId: route?.driverEmployeeId ?? null,
      status: TransportTripStatus.ACTIVE,
      startedAt,
      startLat: firstPt.lat,
      startLng: firstPt.lng,
      distanceKm: 0,
      startedVia: 'MANUAL',
      notes: SIM_NOTE,
    },
  });

  console.log(`🚌 Live simulation started on ${vehicle.plateNumber} (${route?.name ?? 'No route'}) — trip ${trip.id}`);
  await seedSampleBoarding(trip.id, students, startedAt);

  for (let i = 0; i < KALAR_TRIP_POINTS.length; i++) {
    const pt = KALAR_TRIP_POINTS[i];
    const now = new Date();

    await prisma.transportLocationLog.create({
      data: {
        tripId: trip.id,
        vehicleId: vehicle.id,
        latitude: pt.lat,
        longitude: pt.lng,
        speed: pt.speed,
        accuracy: pt.accuracy,
        recordedAt: now,
      },
    });

    await prisma.vehicle.update({
      where: { id: vehicle.id },
      data: {
        currentLatitude: pt.lat,
        currentLongitude: pt.lng,
        lastLocationUpdate: now,
      },
    });

    console.log(
      `   [${i + 1}/${KALAR_TRIP_POINTS.length}] lat=${pt.lat.toFixed(4)} lng=${pt.lng.toFixed(4)} speed=${pt.speed}km/h acc=±${pt.accuracy}m`,
    );

    if (i < KALAR_TRIP_POINTS.length - 1) {
      await sleep(8_000);
    }
  }

  const distanceKm = calcTotalDistanceKm(KALAR_TRIP_POINTS);
  const endedAt = new Date();
  await prisma.transportTrip.update({
    where: { id: trip.id },
    data: {
      status: TransportTripStatus.COMPLETED,
      endedAt,
      endLat: lastPt.lat,
      endLng: lastPt.lng,
      distanceKm,
    },
  });

  const durationMinutes = Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 60_000));
  console.log(`✅ Live simulation COMPLETED — distance=${distanceKm} km | duration=${durationMinutes} min`);
}

async function main() {
  const { clean, live, plate } = parseArgs(process.argv.slice(2));
  if (clean) {
    await runClean();
  } else if (live) {
    await runLive(plate);
  } else {
    await runInstant(plate);
  }
}

main()
  .catch((err) => {
    console.error('❌ simulateBusTrip error:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
