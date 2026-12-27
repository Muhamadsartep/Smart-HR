import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { isDriverRole, isHrManager, isStrictAdmin } from '../middleware/rbac.js';
import { ensureSchoolTransportSchema } from '../lib/ensureSchoolTransport.js';
import { distanceMetres } from '../lib/haversine.js';
import { notifyParentWebPushByPhone } from '../lib/parentWebPush.js';
import { ATTENDANCE_TIMEZONE, addBaghdadDays, baghdadDateKey, baghdadDayStart } from '../businessLogic.js';

const router = Router();

function canManageTransport(req: Request): boolean {
  return (
    isStrictAdmin(req) ||
    isHrManager(req) ||
    req.user?.customPermissions?.['action:school-transport:manage'] === true
  );
}

function canAccessTransport(req: Request): boolean {
  return (
    canManageTransport(req) ||
    isDriverRole(req) ||
    req.user?.canDriveFleet === true ||
    req.user?.customPermissions?.['page:school-transport'] === true
  );
}

function normalizeBoardingStatus(raw: unknown): 'BOARDED' | 'DROPPED' | 'DROPPED_OFF' | 'ABSENT' | null {
  const s = String(raw || '').toUpperCase().trim();
  if (s === 'ALIGHTED') return 'DROPPED_OFF';
  if (s === 'BOARDED' || s === 'DROPPED' || s === 'DROPPED_OFF' || s === 'ABSENT') {
    return s;
  }
  return null;
}

function computeBoardingCounts(
  logs: Array<{ studentId: string; eventType: string }>,
  totalStudents: number,
): { boarded: number; droppedOff: number; absent: number; pending: number; totalStudents: number } {
  let boarded = 0;
  let droppedOff = 0;
  let absent = 0;
  const seen = new Set<string>();
  for (const log of logs) {
    if (seen.has(log.studentId)) continue;
    seen.add(log.studentId);
    if (log.eventType === 'BOARDED') boarded++;
    else if (log.eventType === 'DROPPED_OFF' || log.eventType === 'DROPPED') droppedOff++;
    else if (log.eventType === 'ABSENT') absent++;
  }
  const pending = Math.max(0, totalStudents - boarded - droppedOff - absent);
  return { boarded, droppedOff, absent, pending, totalStudents };
}

function parseCoords(latRaw: unknown, lngRaw: unknown): { lat: number; lng: number } | null {
  if (latRaw == null || lngRaw == null || typeof latRaw === 'boolean' || typeof lngRaw === 'boolean') {
    return null;
  }
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function fmtBaghdadIso(date: Date | null | undefined): string | null {
  if (!date) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (t: string) => parts.find(p => p.type === t)?.value || '00';
  const hh = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hh}:${get('minute')}:${get('second')}+03:00`;
}

const OFF_ROUTE_COOLDOWN_MS = 3 * 60 * 1000;
const SIGNAL_LOST_THRESHOLD_MS = 3 * 60 * 1000; // 3 minutes so a quick call doesn't fire false critical alerts
const MAX_ACCEPTED_ACCURACY_M = 100;
const MAX_OFF_ROUTE_ACCURACY_M = 50;
const OFF_ROUTE_MIN_CORRIDOR_M = 200; // Explicit corridor tolerance floor (meters)
const ANCHOR_TTL_MS = 5 * 60 * 1000;
const MAX_PAST_TIMESTAMP_MS = 24 * 60 * 60 * 1000;
const MAX_FUTURE_TIMESTAMP_MS = 5 * 60 * 1000;
const LOG_RETENTION_DAYS = 45;
const ALERT_RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

// Tracks consecutive high-accuracy off-route fixes per active trip (requires >= 2 consecutive hits)
const tripOffRouteHits = new Map<string, number>();

export function getTripOffRouteHits(tripId: string): number {
  return tripOffRouteHits.get(tripId) ?? 0;
}

function clampRadiusMeters(raw: unknown, fallback = 150): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(30, Math.min(5000, Math.round(n)));
}

function parseShiftTimeMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

const WEEKDAY_TO_INDEX: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

function isWithinBaghdadShiftWindow(
  route: { shiftStart: string | null; shiftEnd: string | null; shiftDays: number[] },
  refDate: Date,
): boolean {
  const startMin = parseShiftTimeMinutes(route.shiftStart);
  const endMin = parseShiftTimeMinutes(route.shiftEnd);
  if (startMin == null || endMin == null) return false;

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Baghdad',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(refDate);

  const weekdayStr = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const dayIndex = WEEKDAY_TO_INDEX[weekdayStr];
  if (dayIndex === undefined) return false;

  const allowedDays = Array.isArray(route.shiftDays) && route.shiftDays.length > 0
    ? route.shiftDays
    : [0, 1, 2, 3, 4, 6];
  if (!allowedDays.includes(dayIndex)) return false;

  const hhRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hh = hhRaw === 24 ? 0 : hhRaw;
  const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const wallMin = hh * 60 + mm;

  if (startMin <= endMin) {
    return wallMin >= startMin && wallMin <= endMin;
  }
  // Overnight shift window
  return wallMin >= startMin || wallMin <= endMin;
}

function resolveIncomingTimestamp(raw: unknown, now: Date): Date {
  if (raw == null || raw === '') return now;
  const d = new Date(raw as string | number | Date);
  if (isNaN(d.getTime())) return now;
  const diff = now.getTime() - d.getTime();
  if (diff > MAX_PAST_TIMESTAMP_MS) return now; // older than 24h rejected -> use server now
  if (d.getTime() - now.getTime() > MAX_FUTURE_TIMESTAMP_MS) return now; // >5m in future rejected -> use server now
  return d;
}

function sanitizeAccuracy(raw: unknown): number | null {
  if (raw == null || raw === '' || typeof raw === 'boolean') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/** Speed is standardized as km/h across both POST /trips/:id/location and POST /driver/ping. */
function sanitizeSpeedKmh(body: Record<string, any>): number | null {
  const raw = body.speedKmh ?? body.speed;
  if (raw == null || raw === '' || typeof raw === 'boolean') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function sanitizeShiftDays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [0, 1, 2, 3, 4, 6];
  const valid = Array.from(
    new Set(raw.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)),
  );
  return valid.sort((a, b) => a - b);
}

/** Perpendicular distance in metres from point (lat, lng) to line segment (a -> b) using local equirectangular projection. */
function distancePointToSegmentMetres(
  lat: number,
  lng: number,
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const R = 6_371_000;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const toX = (lon: number) => ((lon - lng) * Math.PI / 180) * R * cosLat;
  const toY = (la: number) => ((la - lat) * Math.PI / 180) * R;

  const ax = toX(aLng);
  const ay = toY(aLat);
  const bx = toX(bLng);
  const by = toY(bLat);
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return distanceMetres(lat, lng, aLat, aLng);

  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(projX, projY);
}

function evaluateRouteDeviation(
  lat: number,
  lng: number,
  stops: Array<{ id: string; name: string; latitude: number; longitude: number; radiusMeters: number }>,
): { minDistanceMeters: number; thresholdMeters: number; nearestStop: { id: string; name: string; radiusMeters: number } } {
  let nearestStop = stops[0];
  let nearestStopDist = distanceMetres(lat, lng, stops[0].latitude, stops[0].longitude);

  for (let i = 1; i < stops.length; i++) {
    const d = distanceMetres(lat, lng, stops[i].latitude, stops[i].longitude);
    if (d < nearestStopDist) {
      nearestStopDist = d;
      nearestStop = stops[i];
    }
  }

  let minSegmentDist = nearestStopDist;
  for (let i = 1; i < stops.length; i++) {
    const segDist = distancePointToSegmentMetres(
      lat,
      lng,
      stops[i - 1].latitude,
      stops[i - 1].longitude,
      stops[i].latitude,
      stops[i].longitude,
    );
    if (segDist < minSegmentDist) {
      minSegmentDist = segDist;
    }
  }

  const thresholdMeters = Math.max(nearestStop.radiusMeters ?? 150, OFF_ROUTE_MIN_CORRIDOR_M);
  return {
    minDistanceMeters: Math.min(nearestStopDist, minSegmentDist),
    thresholdMeters,
    nearestStop,
  };
}

let isCheckingStale = false;

/**
 * Checks every ACTIVE trip for GPS/internet cut-off (> 3 minutes since last location log or trip start).
 * Guarded by an in-memory mutex flag and batches employee name lookups (no N+1).
 */
export async function checkStaleActiveTrips(nowOverride?: Date): Promise<number> {
  if (isCheckingStale) return 0;
  isCheckingStale = true;
  try {
    await ensureSchoolTransportSchema();
    const now = nowOverride ?? new Date();
    const cutoff = new Date(now.getTime() - SIGNAL_LOST_THRESHOLD_MS);

    const activeTrips = await prisma.transportTrip.findMany({
      where: { status: 'ACTIVE' },
      include: {
        route: { select: { id: true, driverName: true } },
        locationLogs: { orderBy: { recordedAt: 'desc' }, take: 1 },
      },
    });

    const staleTrips = activeTrips.filter((trip) => {
      const lastSeen = trip.locationLogs[0]?.recordedAt ?? trip.startedAt;
      return lastSeen.getTime() <= cutoff.getTime();
    });
    if (staleTrips.length === 0) return 0;

    // Batch check existing open SIGNAL_LOST alerts
    const openAlerts = await prisma.transportAlert.findMany({
      where: {
        tripId: { in: staleTrips.map((t) => t.id) },
        type: 'SIGNAL_LOST',
        resolvedAt: null,
      },
      select: { tripId: true },
    });
    const openSet = new Set(openAlerts.map((a) => a.tripId));

    const needingAlert = staleTrips.filter((t) => !openSet.has(t.id));
    if (needingAlert.length === 0) return 0;

    // Batch employee name lookups (no N+1)
    const missingDriverIds = Array.from(
      new Set(
        needingAlert
          .filter((t) => !t.route?.driverName && t.driverEmployeeId)
          .map((t) => t.driverEmployeeId as string),
      ),
    );
    const empRows = missingDriverIds.length > 0
      ? await prisma.employee.findMany({
          where: { id: { in: missingDriverIds } },
          select: { id: true, firstName: true, lastName: true },
        })
      : [];
    const empNameMap = new Map(empRows.map((e) => [e.id, `${e.firstName} ${e.lastName}`] as const));

    const alertData = needingAlert.map((trip) => {
      const lastLog = trip.locationLogs[0] ?? null;
      const driverName =
        trip.route?.driverName ??
        (trip.driverEmployeeId ? empNameMap.get(trip.driverEmployeeId) ?? null : null);
      return {
        tripId: trip.id,
        routeId: trip.routeId ?? null,
        vehicleId: trip.vehicleId,
        driverEmployeeId: trip.driverEmployeeId,
        driverName,
        type: 'SIGNAL_LOST',
        severity: 'CRITICAL',
        message: 'پچڕانی ئینتەرنێت یان GPS لە کاتی گەشتدا',
        latitude: lastLog?.latitude ?? trip.startLat,
        longitude: lastLog?.longitude ?? trip.startLng,
        createdAt: now,
      };
    });

    await prisma.transportAlert.createMany({ data: alertData });
    return alertData.length;
  } finally {
    isCheckingStale = false;
  }
}

/** Daily retention cleanup: remove location logs >45 days old and resolved alerts >90 days old. */
export async function cleanupOldTransportLogs(nowOverride?: Date): Promise<{ deletedLogs: number; deletedAlerts: number }> {
  await ensureSchoolTransportSchema();
  const now = nowOverride ?? new Date();
  const logCutoff = new Date(now.getTime() - LOG_RETENTION_DAYS * DAY_MS);
  const alertCutoff = new Date(now.getTime() - ALERT_RETENTION_DAYS * DAY_MS);

  const [logsRes, alertsRes] = await Promise.all([
    prisma.transportLocationLog.deleteMany({ where: { recordedAt: { lt: logCutoff } } }),
    prisma.transportAlert.deleteMany({ where: { resolvedAt: { not: null, lt: alertCutoff } } }),
  ]);
  return { deletedLogs: logsRes.count, deletedAlerts: alertsRes.count };
}

let alertsMonitorTimer: ReturnType<typeof setInterval> | null = null;
let retentionTimer: ReturnType<typeof setInterval> | null = null;
export function startSchoolTransportAlertsMonitor(): void {
  if (!alertsMonitorTimer) {
    alertsMonitorTimer = setInterval(() => {
      checkStaleActiveTrips().catch((err) => {
        console.warn('checkStaleActiveTrips error:', err);
      });
    }, 60_000);
    if (typeof alertsMonitorTimer.unref === 'function') {
      alertsMonitorTimer.unref();
    }
  }
  if (!retentionTimer) {
    retentionTimer = setInterval(() => {
      cleanupOldTransportLogs().catch((err) => {
        console.warn('cleanupOldTransportLogs error:', err);
      });
    }, DAY_MS);
    if (typeof retentionTimer.unref === 'function') {
      retentionTimer.unref();
    }
  }
}

/**
 * Shared location logging, vehicle update (only when point is newer),
 * SIGNAL_LOST auto-resolve, and 2-consecutive-hit OFF_ROUTE detection.
 */
async function recordTripLocation(params: {
  trip: { id: string; routeId: string | null; vehicleId: string; driverEmployeeId: string | null };
  lat: number;
  lng: number;
  accuracy: number | null;
  speedKmh: number | null;
  pointTime: Date;
  now: Date;
}): Promise<{ ignored: boolean; reason?: 'LOW_ACCURACY'; log?: any }> {
  const { trip, lat, lng, accuracy, speedKmh, pointTime, now } = params;

  if (accuracy != null && accuracy > MAX_ACCEPTED_ACCURACY_M) {
    return { ignored: true, reason: 'LOW_ACCURACY' };
  }

  const log = await prisma.transportLocationLog.create({
    data: {
      tripId: trip.id,
      vehicleId: trip.vehicleId,
      latitude: lat,
      longitude: lng,
      speed: speedKmh,
      accuracy,
      recordedAt: pointTime,
    },
  });

  // Only advance Vehicle live position if incoming point is newer (prevents offline flush overwrite)
  const vehicle = await prisma.vehicle.findUnique({
    where: { id: trip.vehicleId },
    select: { lastLocationUpdate: true },
  });
  if (!vehicle?.lastLocationUpdate || pointTime.getTime() >= vehicle.lastLocationUpdate.getTime()) {
    await prisma.vehicle.update({
      where: { id: trip.vehicleId },
      data: {
        currentLatitude: lat,
        currentLongitude: lng,
        lastLocationUpdate: pointTime,
      },
    });
  }

  // Auto-resolve any open SIGNAL_LOST alert when valid coordinates arrive
  await prisma.transportAlert.updateMany({
    where: { tripId: trip.id, type: 'SIGNAL_LOST', resolvedAt: null },
    data: { resolvedAt: now },
  });

  // OFF_ROUTE detection: requires route with >= 2 stops, accuracy <= 50m, and 2 consecutive off-route fixes
  if (trip.routeId && (accuracy == null || accuracy <= MAX_OFF_ROUTE_ACCURACY_M)) {
    const routeWithStops = await prisma.schoolRoute.findUnique({
      where: { id: trip.routeId },
      include: { stops: { orderBy: { orderIndex: 'asc' } } },
    });
    if (routeWithStops && routeWithStops.stops.length >= 2) {
      const { minDistanceMeters, thresholdMeters } = evaluateRouteDeviation(
        lat,
        lng,
        routeWithStops.stops,
      );
      if (minDistanceMeters > thresholdMeters) {
        const nextHits = (tripOffRouteHits.get(trip.id) ?? 0) + 1;
        tripOffRouteHits.set(trip.id, nextHits);

        if (nextHits >= 2) {
          const cooldownSince = new Date(now.getTime() - OFF_ROUTE_COOLDOWN_MS);
          const recentAlert = await prisma.transportAlert.findFirst({
            where: {
              tripId: trip.id,
              type: 'OFF_ROUTE',
              createdAt: { gte: cooldownSince },
            },
            select: { id: true },
          });
          if (!recentAlert) {
            let driverName = routeWithStops.driverName ?? null;
            if (!driverName && trip.driverEmployeeId) {
              const emp = await prisma.employee.findUnique({
                where: { id: trip.driverEmployeeId },
                select: { firstName: true, lastName: true },
              });
              if (emp) driverName = `${emp.firstName} ${emp.lastName}`;
            }
            const distRounded = Math.round(minDistanceMeters);
            await prisma.transportAlert.create({
              data: {
                tripId: trip.id,
                routeId: trip.routeId,
                vehicleId: trip.vehicleId,
                driverEmployeeId: trip.driverEmployeeId,
                driverName,
                type: 'OFF_ROUTE',
                severity: 'WARNING',
                message: `پاسەکە لە هێڵی دیاریکراو دەرچووە (${distRounded} مەتر دوورە)`,
                latitude: lat,
                longitude: lng,
                createdAt: now,
              },
            });
          }
        }
      } else {
        tripOffRouteHits.set(trip.id, 0);
        await prisma.transportAlert.updateMany({
          where: { tripId: trip.id, type: 'OFF_ROUTE', resolvedAt: null },
          data: { resolvedAt: now },
        });
      }
    }
  }

  return { ignored: false, log };
}

router.use(async (_req: Request, _res: Response, next) => {
  await ensureSchoolTransportSchema();
  next();
});

// ── DRIVER PORTAL SUMMARY (/driver/me) ───────────────────────────────────────
router.get('/driver/me', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const userId = req.user.id;
    const isAdminOrHr = canManageTransport(req);
    const requestedRouteId = typeof req.query.routeId === 'string' ? req.query.routeId.trim() : '';

    // Find driver's assigned active routes (or any active route if Admin/HR previews)
    const routes = await prisma.schoolRoute.findMany({
      where: {
        isActive: true,
        ...(isAdminOrHr
          ? (requestedRouteId ? { id: requestedRouteId } : {})
          : { driverEmployeeId: userId }),
      },
      include: {
        vehicle: {
          select: {
            id: true,
            plateNumber: true,
            model: true,
            year: true,
            status: true,
            currentLatitude: true,
            currentLongitude: true,
            lastLocationUpdate: true,
          },
        },
        stops: {
          orderBy: { orderIndex: 'asc' },
          include: {
            passengers: {
              where: { isActive: true },
              orderBy: { studentName: 'asc' },
            },
          },
        },
        passengers: {
          where: { isActive: true },
          include: { stop: { select: { id: true, name: true, orderIndex: true, scheduledTime: true } } },
          orderBy: { studentName: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });

    const vehicleIds = Array.from(new Set(routes.map((r) => r.vehicleId).filter((id): id is string => Boolean(id))));

    const activeTrip = vehicleIds.length > 0 || !isAdminOrHr
      ? await prisma.transportTrip.findFirst({
          where: {
            status: 'ACTIVE',
            ...(isAdminOrHr && vehicleIds.length > 0
              ? { vehicleId: { in: vehicleIds } }
              : {
                  OR: [
                    { driverEmployeeId: userId },
                    ...(vehicleIds.length > 0 ? [{ vehicleId: { in: vehicleIds } }] : []),
                  ],
                }),
          },
          include: {
            route: { include: { stops: { orderBy: { orderIndex: 'asc' } } } },
            vehicle: {
              select: {
                id: true,
                plateNumber: true,
                model: true,
                year: true,
                currentLatitude: true,
                currentLongitude: true,
                lastLocationUpdate: true,
              },
            },
            locationLogs: { orderBy: { recordedAt: 'asc' } },
            boardingLogs: {
              include: { student: { select: { id: true, studentName: true, guardianName: true, guardianPhone: true, stopId: true } } },
              orderBy: { updatedAt: 'desc' },
            },
          },
          orderBy: { startedAt: 'desc' },
        })
      : null;

    const primaryRoute = activeTrip?.routeId
      ? routes.find((r) => r.id === activeTrip.routeId) ?? routes[0] ?? null
      : routes[0] ?? null;
    const totalStudentsOnPrimary = primaryRoute?.passengers?.length ?? 0;

    const recentTripsRaw = await prisma.transportTrip.findMany({
      where: {
        status: 'COMPLETED',
        ...(isAdminOrHr && requestedRouteId
          ? { routeId: requestedRouteId }
          : { driverEmployeeId: userId }),
      },
      include: {
        route: {
          select: {
            id: true,
            name: true,
            code: true,
            _count: { select: { passengers: { where: { isActive: true } } } },
          },
        },
        vehicle: { select: { id: true, plateNumber: true, model: true } },
        boardingLogs: { select: { studentId: true, eventType: true } },
      },
      orderBy: { startedAt: 'desc' },
      take: 20,
    });

    const rewards = await prisma.driverReward.findMany({
      where: { driverEmployeeId: userId },
      orderBy: { awardedAt: 'desc' },
      take: 20,
    });
    const totalRewardAmount = rewards.reduce((sum, r) => sum + Number(r.amount || 0), 0);

    const activeBoardingMap: Record<string, { status: string; busStopId: string | null; note: string | null; recordedAt: string }> = {};
    if (activeTrip) {
      for (const b of activeTrip.boardingLogs) {
        if (!activeBoardingMap[b.studentId]) {
          activeBoardingMap[b.studentId] = {
            status: b.eventType,
            busStopId: b.busStopId,
            note: b.note,
            recordedAt: b.recordedAt.toISOString(),
          };
        }
      }
    }

    res.json({
      routes,
      primaryRoute,
      vehicle: activeTrip?.vehicle ?? primaryRoute?.vehicle ?? null,
      activeTrip: activeTrip
        ? {
            ...activeTrip,
            startedAtBaghdad: fmtBaghdadIso(activeTrip.startedAt),
            boardingStatuses: activeBoardingMap,
            boardingCounts: computeBoardingCounts(activeTrip.boardingLogs, totalStudentsOnPrimary),
          }
        : null,
      recentTrips: recentTripsRaw.map((t) => {
        const endRef = t.endedAt ?? new Date();
        const durationMinutes = Math.max(0, Math.round((endRef.getTime() - t.startedAt.getTime()) / 60000));
        const stuCount = t.route?._count?.passengers ?? 0;
        return {
          id: t.id,
          status: t.status,
          startedVia: t.startedVia,
          startedAt: t.startedAt,
          endedAt: t.endedAt,
          startedAtBaghdad: fmtBaghdadIso(t.startedAt),
          endedAtBaghdad: fmtBaghdadIso(t.endedAt),
          distanceKm: t.distanceKm,
          durationMinutes,
          route: t.route ? { id: t.route.id, name: t.route.name, code: t.route.code } : null,
          vehicle: t.vehicle,
          boardingCounts: computeBoardingCounts(t.boardingLogs, stuCount),
        };
      }),
      rewards: {
        totalRewardAmount,
        rewardCount: rewards.length,
        items: rewards.map((r) => ({ ...r, amount: Number(r.amount), awardedAtBaghdad: fmtBaghdadIso(r.awardedAt) })),
      },
    });
  } catch (error) {
    console.error('GET /school-transport/driver/me error:', error);
    res.status(500).json({ error: 'Failed to load driver portal data' });
  }
});

// ── BUSES & ACTIVE TRIPS ─────────────────────────────────────────────────────
router.get('/buses', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const vehicles = await prisma.vehicle.findMany({
      include: {
        assignments: {
          where: { checkInTime: null },
          include: {
            employee: { select: { id: true, firstName: true, lastName: true, employeeId: true, phone: true } },
          },
          take: 1,
        },
        schoolRoutes: {
          where: { isActive: true },
          include: {
            stops: { orderBy: { orderIndex: 'asc' } },
            _count: { select: { passengers: { where: { isActive: true } } } },
          },
        },
        transportTrips: {
          where: { status: 'ACTIVE' },
          include: {
            route: { include: { stops: { orderBy: { orderIndex: 'asc' } } } },
            locationLogs: { orderBy: { recordedAt: 'asc' } },
            boardingLogs: { include: { student: true }, orderBy: { recordedAt: 'desc' } },
          },
          take: 1,
          orderBy: { startedAt: 'desc' },
        },
      },
      orderBy: { plateNumber: 'asc' },
    });

    const formatted = vehicles.map((v) => {
      const activeTrip = v.transportTrips[0] ?? null;
      const totalStudents = v.schoolRoutes.reduce((sum, r) => sum + (r._count?.passengers ?? 0), 0);
      return {
        id: v.id,
        plateNumber: v.plateNumber,
        model: v.model,
        year: v.year,
        status: v.status,
        currentLatitude: v.currentLatitude,
        currentLongitude: v.currentLongitude,
        lastLocationUpdate: v.lastLocationUpdate,
        activeAssignment: v.assignments[0] ?? null,
        routes: v.schoolRoutes,
        activeTrip: activeTrip
          ? {
              ...activeTrip,
              startedAtBaghdad: fmtBaghdadIso(activeTrip.startedAt),
              boardingCounts: computeBoardingCounts(activeTrip.boardingLogs, totalStudents),
            }
          : null,
      };
    });

    res.json(formatted);
  } catch (error) {
    console.error('GET /school-transport/buses error:', error);
    res.status(500).json({ error: 'Failed to load buses' });
  }
});

// ── DRIVERS LIST ─────────────────────────────────────────────────────────────
router.get('/drivers', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const drivers = await prisma.employee.findMany({
      where: {
        isActive: true,
        status: { not: 'SUSPENDED' },
        OR: [
          { canDriveFleet: true },
          { role: { name: 'DRIVER' } },
        ],
      },
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        phone: true,
        department: { select: { id: true, name: true } },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    res.json(drivers);
  } catch (error) {
    console.error('GET /school-transport/drivers error:', error);
    res.status(500).json({ error: 'Failed to load drivers' });
  }
});

// ── ROUTES CRUD ──────────────────────────────────────────────────────────────
router.get('/routes', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const routes = await prisma.schoolRoute.findMany({
      include: {
        vehicle: { select: { id: true, plateNumber: true, model: true, status: true, currentLatitude: true, currentLongitude: true } },
        stops: { orderBy: { orderIndex: 'asc' } },
        passengers: { where: { isActive: true }, orderBy: { studentName: 'asc' } },
        trips: { where: { status: 'ACTIVE' }, take: 1, orderBy: { startedAt: 'desc' } },
      },
      orderBy: { name: 'asc' },
    });
    res.json(routes);
  } catch (error) {
    console.error('GET /school-transport/routes error:', error);
    res.status(500).json({ error: 'Failed to load routes' });
  }
});

router.post('/routes', async (req: Request, res: Response) => {
  if (!canManageTransport(req)) {
    return res.status(403).json({ error: 'Forbidden: Admin or HR required' });
  }
  try {
    const {
      name,
      code,
      vehicleId,
      driverEmployeeId,
      driverName,
      driverPhone,
      isActive,
      autoStartEnabled,
      shiftStart,
      shiftEnd,
      shiftDays,
      startMinDistanceMeters,
      startMinSpeedKmh,
    } = req.body;
    if (!name?.trim() || !code?.trim()) {
      return res.status(400).json({ error: 'Route name and code are required' });
    }

    let resolvedDriverName = driverName ? String(driverName).trim() : null;
    let resolvedDriverPhone = driverPhone ? String(driverPhone).trim() : null;
    const cleanDriverId = driverEmployeeId ? String(driverEmployeeId).trim() : null;

    if (cleanDriverId && (!resolvedDriverName || !resolvedDriverPhone)) {
      const emp = await prisma.employee.findUnique({
        where: { id: cleanDriverId },
        select: { firstName: true, lastName: true, phone: true },
      });
      if (emp) {
        if (!resolvedDriverName) resolvedDriverName = `${emp.firstName} ${emp.lastName}`;
        if (!resolvedDriverPhone) resolvedDriverPhone = emp.phone ?? null;
      }
    }

    const minDist = Number.isFinite(Number(startMinDistanceMeters))
      ? Math.max(10, Math.min(1000, Math.round(Number(startMinDistanceMeters))))
      : 40;
    const minSpeed = Number.isFinite(Number(startMinSpeedKmh))
      ? Math.max(1, Math.min(120, Number(startMinSpeedKmh)))
      : 8;

    const route = await prisma.schoolRoute.create({
      data: {
        name: String(name).trim(),
        code: String(code).trim().toUpperCase(),
        vehicleId: vehicleId ? String(vehicleId).trim() : null,
        driverEmployeeId: cleanDriverId,
        driverName: resolvedDriverName,
        driverPhone: resolvedDriverPhone,
        isActive: isActive !== false,
        autoStartEnabled: Boolean(autoStartEnabled),
        shiftStart: shiftStart ? String(shiftStart).trim() : null,
        shiftEnd: shiftEnd ? String(shiftEnd).trim() : null,
        shiftDays: sanitizeShiftDays(shiftDays),
        startMinDistanceMeters: minDist,
        startMinSpeedKmh: minSpeed,
      },
      include: {
        vehicle: { select: { id: true, plateNumber: true, model: true, status: true } },
        stops: true,
      },
    });
    res.status(201).json(route);
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ error: 'Route code already exists' });
    }
    console.error('POST /school-transport/routes error:', error);
    res.status(500).json({ error: 'Failed to create route' });
  }
});

router.put('/routes/:id', async (req: Request, res: Response) => {
  if (!canManageTransport(req)) {
    return res.status(403).json({ error: 'Forbidden: Admin or HR required' });
  }
  try {
    const id = String(req.params.id);
    const {
      name,
      code,
      vehicleId,
      driverEmployeeId,
      driverName,
      driverPhone,
      isActive,
      autoStartEnabled,
      shiftStart,
      shiftEnd,
      shiftDays,
      startMinDistanceMeters,
      startMinSpeedKmh,
    } = req.body;

    let resolvedDriverName = driverName !== undefined ? (driverName ? String(driverName).trim() : null) : undefined;
    let resolvedDriverPhone = driverPhone !== undefined ? (driverPhone ? String(driverPhone).trim() : null) : undefined;
    const cleanDriverId = driverEmployeeId !== undefined ? (driverEmployeeId ? String(driverEmployeeId).trim() : null) : undefined;

    if (cleanDriverId && !resolvedDriverName) {
      const emp = await prisma.employee.findUnique({
        where: { id: cleanDriverId },
        select: { firstName: true, lastName: true, phone: true },
      });
      if (emp) {
        resolvedDriverName = `${emp.firstName} ${emp.lastName}`;
        if (resolvedDriverPhone === undefined) resolvedDriverPhone = emp.phone ?? null;
      }
    }

    const updated = await prisma.schoolRoute.update({
      where: { id },
      data: {
        ...(name !== undefined && { name: String(name).trim() }),
        ...(code !== undefined && { code: String(code).trim().toUpperCase() }),
        ...(vehicleId !== undefined && { vehicleId: vehicleId ? String(vehicleId).trim() : null }),
        ...(cleanDriverId !== undefined && { driverEmployeeId: cleanDriverId }),
        ...(resolvedDriverName !== undefined && { driverName: resolvedDriverName }),
        ...(resolvedDriverPhone !== undefined && { driverPhone: resolvedDriverPhone }),
        ...(isActive !== undefined && { isActive: Boolean(isActive) }),
        ...(autoStartEnabled !== undefined && { autoStartEnabled: Boolean(autoStartEnabled) }),
        ...(shiftStart !== undefined && { shiftStart: shiftStart ? String(shiftStart).trim() : null }),
        ...(shiftEnd !== undefined && { shiftEnd: shiftEnd ? String(shiftEnd).trim() : null }),
        ...(shiftDays !== undefined && { shiftDays: sanitizeShiftDays(shiftDays) }),
        ...(startMinDistanceMeters !== undefined && Number.isFinite(Number(startMinDistanceMeters)) && {
          startMinDistanceMeters: Math.max(10, Math.min(1000, Math.round(Number(startMinDistanceMeters)))),
        }),
        ...(startMinSpeedKmh !== undefined && Number.isFinite(Number(startMinSpeedKmh)) && {
          startMinSpeedKmh: Math.max(1, Math.min(120, Number(startMinSpeedKmh))),
        }),
      },
      include: {
        vehicle: { select: { id: true, plateNumber: true, model: true, status: true } },
        stops: { orderBy: { orderIndex: 'asc' } },
      },
    });
    res.json(updated);
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Route not found' });
    if (error?.code === 'P2002') return res.status(409).json({ error: 'Route code already exists' });
    console.error('PUT /school-transport/routes/:id error:', error);
    res.status(500).json({ error: 'Failed to update route' });
  }
});

router.delete('/routes/:id', async (req: Request, res: Response) => {
  if (!canManageTransport(req)) {
    return res.status(403).json({ error: 'Forbidden: Admin or HR required' });
  }
  try {
    const id = String(req.params.id);
    const activeTrip = await prisma.transportTrip.findFirst({ where: { routeId: id, status: 'ACTIVE' } });
    if (activeTrip) {
      return res.status(409).json({ error: 'Cannot delete a route with an active trip' });
    }
    await prisma.schoolRoute.delete({ where: { id } });
    res.json({ success: true });
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Route not found' });
    console.error('DELETE /school-transport/routes/:id error:', error);
    res.status(500).json({ error: 'Failed to delete route' });
  }
});

// ── STOPS CRUD ───────────────────────────────────────────────────────────────
router.post('/routes/:routeId/stops', async (req: Request, res: Response) => {
  if (!canManageTransport(req)) {
    return res.status(403).json({ error: 'Forbidden: Admin or HR required' });
  }
  try {
    const routeId = String(req.params.routeId);
    const { name, latitude, longitude, radiusMeters, orderIndex, scheduledTime } = req.body;
    const coords = parseCoords(latitude, longitude);
    if (!name?.trim() || !coords) {
      return res.status(400).json({ error: 'Stop name and valid latitude/longitude are required' });
    }
    const stop = await prisma.busStop.create({
      data: {
        routeId,
        name: String(name).trim(),
        latitude: coords.lat,
        longitude: coords.lng,
        radiusMeters: clampRadiusMeters(radiusMeters, 150),
        orderIndex: Number.isFinite(Number(orderIndex)) ? Math.round(Number(orderIndex)) : 0,
        scheduledTime: scheduledTime ? String(scheduledTime).trim() : null,
      },
    });
    res.status(201).json(stop);
  } catch (error) {
    console.error('POST /school-transport/routes/:routeId/stops error:', error);
    res.status(500).json({ error: 'Failed to add bus stop' });
  }
});

router.put('/stops/:id', async (req: Request, res: Response) => {
  if (!canManageTransport(req)) {
    return res.status(403).json({ error: 'Forbidden: Admin or HR required' });
  }
  try {
    const id = String(req.params.id);
    const { name, latitude, longitude, radiusMeters, orderIndex, scheduledTime } = req.body;
    const coords = (latitude !== undefined || longitude !== undefined) ? parseCoords(latitude, longitude) : undefined;
    if ((latitude !== undefined || longitude !== undefined) && !coords) {
      return res.status(400).json({ error: 'Invalid latitude/longitude' });
    }

    const updated = await prisma.busStop.update({
      where: { id },
      data: {
        ...(name !== undefined && { name: String(name).trim() }),
        ...(coords && { latitude: coords.lat, longitude: coords.lng }),
        ...(radiusMeters !== undefined && { radiusMeters: clampRadiusMeters(radiusMeters, 150) }),
        ...(orderIndex !== undefined && { orderIndex: Math.round(Number(orderIndex) || 0) }),
        ...(scheduledTime !== undefined && { scheduledTime: scheduledTime ? String(scheduledTime).trim() : null }),
      },
    });
    res.json(updated);
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Stop not found' });
    res.status(500).json({ error: 'Failed to update bus stop' });
  }
});

router.delete('/stops/:id', async (req: Request, res: Response) => {
  if (!canManageTransport(req)) {
    return res.status(403).json({ error: 'Forbidden: Admin or HR required' });
  }
  try {
    await prisma.busStop.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Stop not found' });
    res.status(500).json({ error: 'Failed to delete bus stop' });
  }
});

// ── STUDENTS CRUD ────────────────────────────────────────────────────────────
router.get('/students', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const routeId = typeof req.query.routeId === 'string' ? req.query.routeId.trim() : '';
    const students = await prisma.studentPassenger.findMany({
      where: routeId ? { routeId } : undefined,
      include: {
        route: { select: { id: true, name: true, code: true } },
        stop: { select: { id: true, name: true, scheduledTime: true } },
      },
      orderBy: { studentName: 'asc' },
    });
    res.json(students);
  } catch (error) {
    console.error('GET /school-transport/students error:', error);
    res.status(500).json({ error: 'Failed to load students' });
  }
});

router.post('/students', async (req: Request, res: Response) => {
  if (!canManageTransport(req)) {
    return res.status(403).json({ error: 'Forbidden: Admin or HR required' });
  }
  try {
    const { routeId, stopId, studentName, guardianName, guardianPhone, isActive } = req.body;
    if (!routeId || !studentName?.trim()) {
      return res.status(400).json({ error: 'routeId and studentName are required' });
    }
    const student = await prisma.studentPassenger.create({
      data: {
        routeId: String(routeId),
        stopId: stopId ? String(stopId) : null,
        studentName: String(studentName).trim(),
        guardianName: guardianName ? String(guardianName).trim() : null,
        guardianPhone: guardianPhone ? String(guardianPhone).trim() : null,
        isActive: isActive !== false,
      },
      include: {
        route: { select: { id: true, name: true, code: true } },
        stop: { select: { id: true, name: true, scheduledTime: true } },
      },
    });
    res.status(201).json(student);
  } catch (error) {
    console.error('POST /school-transport/students error:', error);
    res.status(500).json({ error: 'Failed to add student passenger' });
  }
});

router.put('/students/:id', async (req: Request, res: Response) => {
  if (!canManageTransport(req)) {
    return res.status(403).json({ error: 'Forbidden: Admin or HR required' });
  }
  try {
    const { routeId, stopId, studentName, guardianName, guardianPhone, isActive } = req.body;
    const updated = await prisma.studentPassenger.update({
      where: { id: String(req.params.id) },
      data: {
        ...(routeId !== undefined && { routeId: String(routeId) }),
        ...(stopId !== undefined && { stopId: stopId ? String(stopId) : null }),
        ...(studentName !== undefined && { studentName: String(studentName).trim() }),
        ...(guardianName !== undefined && { guardianName: guardianName ? String(guardianName).trim() : null }),
        ...(guardianPhone !== undefined && { guardianPhone: guardianPhone ? String(guardianPhone).trim() : null }),
        ...(isActive !== undefined && { isActive: Boolean(isActive) }),
      },
      include: {
        route: { select: { id: true, name: true, code: true } },
        stop: { select: { id: true, name: true, scheduledTime: true } },
      },
    });
    res.json(updated);
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Student not found' });
    res.status(500).json({ error: 'Failed to update student' });
  }
});

router.delete('/students/:id', async (req: Request, res: Response) => {
  if (!canManageTransport(req)) {
    return res.status(403).json({ error: 'Forbidden: Admin or HR required' });
  }
  try {
    await prisma.studentPassenger.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Student not found' });
    res.status(500).json({ error: 'Failed to delete student' });
  }
});

// ── TRIP LIFECYCLE ───────────────────────────────────────────────────────────
router.post('/trips/start', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const { routeId, vehicleId, driverEmployeeId, startLat, startLng, notes } = req.body;
    if (!vehicleId) {
      return res.status(400).json({ error: 'vehicleId is required' });
    }
    const cleanVehicleId = String(vehicleId).trim();

    const vehicle = await prisma.vehicle.findUnique({ where: { id: cleanVehicleId } });
    if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

    const existingActive = await prisma.transportTrip.findFirst({
      where: { vehicleId: cleanVehicleId, status: 'ACTIVE' },
    });
    if (existingActive) {
      return res.status(409).json({ error: 'This bus already has an active trip in progress', trip: existingActive });
    }

    const isAdminOrHr = canManageTransport(req);
    const route = routeId
      ? await prisma.schoolRoute.findUnique({ where: { id: String(routeId) } })
      : null;

    if (!isAdminOrHr) {
      const openAssignment = await prisma.vehicleAssignment.findFirst({
        where: { vehicleId: cleanVehicleId, employeeId: req.user.id, checkInTime: null },
        select: { id: true },
      });
      const isRouteDriver = route?.driverEmployeeId === req.user.id;
      if (!openAssignment && !isRouteDriver) {
        return res.status(403).json({ error: 'Forbidden: you are not assigned to this bus' });
      }
    }

    const coords = (startLat != null && startLng != null) ? parseCoords(startLat, startLng) : null;
    if ((startLat != null || startLng != null) && !coords) {
      return res.status(400).json({ error: 'Invalid start coordinates' });
    }

    const resolvedDriverId = isAdminOrHr
      ? (driverEmployeeId ? String(driverEmployeeId) : route?.driverEmployeeId ?? req.user.id)
      : req.user.id;

    const now = new Date();
    const trip = await prisma.$transaction(async (tx) => {
      const created = await tx.transportTrip.create({
        data: {
          routeId: route?.id ?? null,
          vehicleId: cleanVehicleId,
          driverEmployeeId: resolvedDriverId,
          status: 'ACTIVE',
          startedVia: 'MANUAL',
          startedAt: now,
          startLat: coords?.lat ?? null,
          startLng: coords?.lng ?? null,
          distanceKm: 0,
          notes: notes ? String(notes).trim() : null,
        },
        include: {
          route: { include: { stops: { orderBy: { orderIndex: 'asc' } } } },
          vehicle: true,
        },
      });

      if (coords) {
        await tx.transportLocationLog.create({
          data: {
            tripId: created.id,
            vehicleId: cleanVehicleId,
            latitude: coords.lat,
            longitude: coords.lng,
            recordedAt: now,
          },
        });
        await tx.vehicle.update({
          where: { id: cleanVehicleId },
          data: {
            currentLatitude: coords.lat,
            currentLongitude: coords.lng,
            lastLocationUpdate: now,
          },
        });
      }

      return created;
    });

    res.status(201).json(trip);
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ error: 'This bus already has an active trip in progress' });
    }
    console.error('POST /school-transport/trips/start error:', error);
    res.status(500).json({ error: 'Failed to start trip' });
  }
});

// ── AUTO-START DRIVER PING ───────────────────────────────────────────────────
/**
 * Accepts { routeId?, vehicleId?, latitude, longitude, accuracy?, speedKmh?, timestamp? }.
 * Speed is standardized in km/h.
 */
router.post('/driver/ping', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const { routeId, vehicleId, latitude, longitude, accuracy, timestamp, recordedAt } = req.body || {};
    const coords = parseCoords(latitude, longitude);
    if (!coords) {
      return res.status(400).json({ error: 'Valid latitude (-90..90) and longitude (-180..180) are required' });
    }
    const acc = sanitizeAccuracy(accuracy);
    if (acc != null && acc > MAX_ACCEPTED_ACCURACY_M) {
      return res.status(200).json({ status: 'IGNORED_LOW_ACCURACY', accuracy: acc });
    }
    const speedKmh = sanitizeSpeedKmh(req.body || {});
    const now = new Date();
    const pointTime = resolveIncomingTimestamp(timestamp ?? recordedAt, now);

    const isAdminOrHr = canManageTransport(req);
    let route = null;
    if (isAdminOrHr && routeId) {
      route = await prisma.schoolRoute.findUnique({ where: { id: String(routeId) } });
    } else if (isAdminOrHr && vehicleId) {
      route = await prisma.schoolRoute.findFirst({
        where: { vehicleId: String(vehicleId), isActive: true },
        orderBy: { updatedAt: 'desc' },
      });
    } else {
      route = await prisma.schoolRoute.findFirst({
        where: {
          driverEmployeeId: req.user.id,
          isActive: true,
          ...(routeId ? { id: String(routeId) } : {}),
          ...(vehicleId ? { vehicleId: String(vehicleId) } : {}),
        },
        orderBy: { updatedAt: 'desc' },
      });
    }

    if (!route || !route.vehicleId) {
      return res.status(404).json({ error: 'No active assigned route with vehicle found' });
    }

    // If an ACTIVE trip already exists for this vehicle, log directly to it
    const activeTrip = await prisma.transportTrip.findFirst({
      where: { vehicleId: route.vehicleId, status: 'ACTIVE' },
    });
    if (activeTrip) {
      const result = await recordTripLocation({
        trip: activeTrip,
        lat: coords.lat,
        lng: coords.lng,
        accuracy: acc,
        speedKmh,
        pointTime,
        now,
      });
      if (result.ignored) {
        return res.status(200).json({ status: 'IGNORED_LOW_ACCURACY' });
      }
      return res.status(200).json({ status: 'LOGGED', tripId: activeTrip.id, log: result.log });
    }

    if (!route.autoStartEnabled) {
      return res.status(200).json({ status: 'AUTO_START_DISABLED' });
    }

    if (!isWithinBaghdadShiftWindow(route, pointTime)) {
      if (route.anchorAt || route.motionHits > 0) {
        await prisma.schoolRoute.update({
          where: { id: route.id },
          data: { anchorLat: null, anchorLng: null, anchorAt: null, motionHits: 0 },
        });
      }
      return res.status(200).json({ status: 'OUTSIDE_SHIFT_WINDOW' });
    }

    // Anchor + 2-hit movement check (prevents 1m GPS jitter from starting a trip)
    const anchorExpired =
      route.anchorLat == null ||
      route.anchorLng == null ||
      route.anchorAt == null ||
      pointTime.getTime() - route.anchorAt.getTime() > ANCHOR_TTL_MS ||
      pointTime.getTime() < route.anchorAt.getTime();

    if (anchorExpired) {
      await prisma.schoolRoute.update({
        where: { id: route.id },
        data: {
          anchorLat: coords.lat,
          anchorLng: coords.lng,
          anchorAt: pointTime,
          motionHits: 0,
        },
      });
      return res.status(200).json({ status: 'ARMED' });
    }

    const movedMeters = distanceMetres(route.anchorLat!, route.anchorLng!, coords.lat, coords.lng);
    const isMoving =
      movedMeters >= route.startMinDistanceMeters ||
      (speedKmh != null && speedKmh >= route.startMinSpeedKmh);

    if (!isMoving) {
      if (route.motionHits !== 0) {
        await prisma.schoolRoute.update({
          where: { id: route.id },
          data: { motionHits: 0 },
        });
      }
      return res.status(200).json({ status: 'STATIONARY', movedMeters: Math.round(movedMeters) });
    }

    const nextHits = route.motionHits + 1;
    if (nextHits < 2) {
      await prisma.schoolRoute.update({
        where: { id: route.id },
        data: { motionHits: nextHits },
      });
      return res.status(200).json({
        status: 'MOTION_DETECTED',
        motionHits: nextHits,
        movedMeters: Math.round(movedMeters),
      });
    }

    // Atomically auto-start trip on 2nd consecutive moving hit
    const anchorLat = route.anchorLat!;
    const anchorLng = route.anchorLng!;
    const anchorAt = route.anchorAt!;
    try {
      const created = await prisma.$transaction(async (tx) => {
        const trip = await tx.transportTrip.create({
          data: {
            routeId: route!.id,
            vehicleId: route!.vehicleId!,
            driverEmployeeId: route!.driverEmployeeId ?? req.user.id,
            status: 'ACTIVE',
            startedVia: 'AUTO_GPS',
            startedAt: anchorAt,
            startLat: anchorLat,
            startLng: anchorLng,
            distanceKm: 0,
          },
        });
        await tx.transportLocationLog.createMany({
          data: [
            {
              tripId: trip.id,
              vehicleId: route!.vehicleId!,
              latitude: anchorLat,
              longitude: anchorLng,
              recordedAt: anchorAt,
            },
            {
              tripId: trip.id,
              vehicleId: route!.vehicleId!,
              latitude: coords.lat,
              longitude: coords.lng,
              speed: speedKmh,
              accuracy: acc,
              recordedAt: pointTime,
            },
          ],
        });
        await tx.vehicle.update({
          where: { id: route!.vehicleId! },
          data: {
            currentLatitude: coords.lat,
            currentLongitude: coords.lng,
            lastLocationUpdate: pointTime,
          },
        });
        await tx.schoolRoute.update({
          where: { id: route!.id },
          data: { anchorLat: null, anchorLng: null, anchorAt: null, motionHits: 0 },
        });
        return trip;
      });
      return res.status(200).json({ status: 'AUTO_STARTED', tripId: created.id });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        const existing = await prisma.transportTrip.findFirst({
          where: { vehicleId: route.vehicleId, status: 'ACTIVE' },
        });
        if (existing) {
          await recordTripLocation({
            trip: existing,
            lat: coords.lat,
            lng: coords.lng,
            accuracy: acc,
            speedKmh,
            pointTime,
            now,
          });
          return res.status(200).json({ status: 'LOGGED', tripId: existing.id });
        }
        return res.status(409).json({ error: 'Trip already active for this vehicle' });
      }
      throw err;
    }
  } catch (error) {
    console.error('POST /school-transport/driver/ping error:', error);
    res.status(500).json({ error: 'Failed to process driver ping' });
  }
});

router.post('/trips/:id/location', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const id = String(req.params.id);
    const { latitude, longitude, accuracy, timestamp, recordedAt } = req.body || {};
    const coords = parseCoords(latitude, longitude);
    if (!coords) {
      return res.status(400).json({ error: 'Valid latitude (-90..90) and longitude (-180..180) are required' });
    }
    const acc = sanitizeAccuracy(accuracy);
    const speedKmh = sanitizeSpeedKmh(req.body || {});
    const now = new Date();
    const pointTime = resolveIncomingTimestamp(timestamp ?? recordedAt, now);

    const trip = await prisma.transportTrip.findUnique({ where: { id } });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    if (trip.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'Trip is not active' });
    }

    if (!canManageTransport(req) && trip.driverEmployeeId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you may only update your own trip' });
    }

    const result = await recordTripLocation({
      trip,
      lat: coords.lat,
      lng: coords.lng,
      accuracy: acc,
      speedKmh,
      pointTime,
      now,
    });

    if (result.ignored) {
      return res.status(200).json({ ignored: true, reason: result.reason });
    }

    res.status(201).json(result.log);
  } catch (error) {
    console.error('POST /school-transport/trips/:id/location error:', error);
    res.status(500).json({ error: 'Failed to log trip location' });
  }
});

router.post('/trips/:id/boarding', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const id = String(req.params.id);
    const { studentId, status, eventType, busStopId, note, lat, lng, forceOverride } = req.body || {};
    const normalized = normalizeBoardingStatus(status ?? eventType);
    if (!studentId || !normalized) {
      return res.status(400).json({ error: 'studentId and status (BOARDED | ALIGHTED | DROPPED_OFF | ABSENT) are required' });
    }

    const [trip, student] = await Promise.all([
      prisma.transportTrip.findUnique({ where: { id } }),
      prisma.studentPassenger.findUnique({
        where: { id: String(studentId) },
        include: { stop: true },
      }),
    ]);
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    if (trip.status !== 'ACTIVE') return res.status(400).json({ error: 'Trip is not active' });
    if (!student) return res.status(404).json({ error: 'Student not found' });

    if (!canManageTransport(req) && trip.driverEmployeeId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Geofence verification against student's assigned BusStop when coordinates are supplied
    const now = new Date();
    const coords = lat != null && lng != null ? parseCoords(lat, lng) : null;
    const targetStopId = busStopId ? String(busStopId) : student.stopId;
    const assignedStop =
      targetStopId && student.stop?.id === targetStopId
        ? student.stop
        : targetStopId
          ? await prisma.busStop.findUnique({ where: { id: targetStopId } })
          : student.stop ?? null;

    if (
      coords &&
      assignedStop &&
      Number.isFinite(assignedStop.latitude) &&
      Number.isFinite(assignedStop.longitude)
    ) {
      const allowedMeters = assignedStop.radiusMeters || 150;
      const distMeters = Math.round(
        distanceMetres(coords.lat, coords.lng, assignedStop.latitude, assignedStop.longitude),
      );
      if (distMeters > allowedMeters) {
        if (!forceOverride) {
          return res.status(409).json({
            code: 'OUTSIDE_GEOFENCE',
            distanceMeters: distMeters,
            allowedMeters,
            message: 'پاسەکە لە بازنەی وێستگەی ئەم خوێندکارەدا نییە',
          });
        }

        // Driver explicitly forced override — log WARNING alert for admin audit
        await prisma.transportAlert.create({
          data: {
            tripId: trip.id,
            routeId: trip.routeId ?? null,
            vehicleId: trip.vehicleId,
            driverEmployeeId: trip.driverEmployeeId,
            type: 'GEOFENCE_OVERRIDE',
            severity: 'WARNING',
            message: `پێشێلکردنی بازنەی وێستگە بۆ ${student.studentName} (${distMeters} مەتر دوور لە وێستگە)`,
            latitude: coords.lat,
            longitude: coords.lng,
            createdAt: now,
          },
        });
      }
    }

    // Use driver-submitted coordinates; if missing, fall back to active trip's latest location
    let eventCoords = coords;
    if (!eventCoords) {
      const latestLoc = await prisma.transportLocationLog.findFirst({
        where: { tripId: trip.id },
        orderBy: { recordedAt: 'desc' },
        select: { latitude: true, longitude: true },
      });
      if (latestLoc && Number.isFinite(latestLoc.latitude) && Number.isFinite(latestLoc.longitude)) {
        eventCoords = { lat: latestLoc.latitude, lng: latestLoc.longitude };
      } else {
        const vehicle = await prisma.vehicle.findUnique({
          where: { id: trip.vehicleId },
          select: { currentLatitude: true, currentLongitude: true },
        });
        if (
          vehicle &&
          vehicle.currentLatitude != null &&
          vehicle.currentLongitude != null &&
          Number.isFinite(vehicle.currentLatitude) &&
          Number.isFinite(vehicle.currentLongitude)
        ) {
          eventCoords = { lat: vehicle.currentLatitude, lng: vehicle.currentLongitude };
        }
      }
    }

    const isBoarded = normalized === 'BOARDED';
    const isAbsent = normalized === 'ABSENT';

    const log = await prisma.transportBoardingLog.upsert({
      where: { tripId_studentId: { tripId: trip.id, studentId: student.id } },
      update: {
        eventType: normalized,
        busStopId: busStopId !== undefined ? (busStopId ? String(busStopId) : null) : undefined,
        note: note !== undefined ? (note ? String(note).trim() : null) : undefined,
        lat: eventCoords?.lat ?? null,
        lng: eventCoords?.lng ?? null,
        ...(isBoarded
          ? {
              boardedLat: eventCoords?.lat ?? null,
              boardedLng: eventCoords?.lng ?? null,
              boardedAt: now,
            }
          : isAbsent
            ? {
                boardedLat: null,
                boardedLng: null,
                boardedAt: null,
              }
            : {}),
        recordedAt: now,
      },
      create: {
        tripId: trip.id,
        studentId: student.id,
        eventType: normalized,
        busStopId: busStopId ? String(busStopId) : (student.stopId ?? null),
        note: note ? String(note).trim() : null,
        lat: eventCoords?.lat ?? null,
        lng: eventCoords?.lng ?? null,
        boardedLat: isBoarded ? (eventCoords?.lat ?? null) : null,
        boardedLng: isBoarded ? (eventCoords?.lng ?? null) : null,
        boardedAt: isBoarded ? now : null,
        recordedAt: now,
      },
      include: { student: true },
    });

    // Fire-and-forget Web Push to parent
    const hhmm = now.toLocaleTimeString('en-GB', {
      timeZone: ATTENDANCE_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const statusText =
      normalized === 'BOARDED'
        ? 'سواربوو'
        : normalized === 'ABSENT'
          ? 'نەهاتوو تۆمارکرا'
          : 'دابەزی';
    notifyParentWebPushByPhone(student.guardianPhone, {
      title: 'پاسی مەکتەب',
      body: `${student.studentName} کاتژمێر ${hhmm} ${statusText}`,
      url: '/parent',
    });

    res.status(201).json({ ...log, status: log.eventType });
  } catch (error) {
    console.error('POST /school-transport/trips/:id/boarding error:', error);
    res.status(500).json({ error: 'Failed to record student boarding' });
  }
});

router.post('/trips/:id/end', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const id = String(req.params.id);
    const { endLat, endLng, notes } = req.body || {};

    const trip = await prisma.transportTrip.findUnique({
      where: { id },
      include: {
        locationLogs: { orderBy: { recordedAt: 'asc' } },
        boardingLogs: {
          include: { student: { select: { id: true, studentName: true } } },
          orderBy: { updatedAt: 'desc' },
        },
      },
    });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    if (trip.status !== 'ACTIVE') return res.status(400).json({ error: 'Trip is already closed' });

    const isAdminOrHr = canManageTransport(req);
    if (!isAdminOrHr && trip.driverEmployeeId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you may only end your own trip' });
    }

    // Child-left-behind safety lock for drivers (Admin Emergency Force End stays allowed)
    if (!isAdminOrHr) {
      const latestByStudent = new Map<string, { eventType: string; studentName: string }>();
      for (const bl of trip.boardingLogs) {
        if (!latestByStudent.has(bl.studentId)) {
          latestByStudent.set(bl.studentId, {
            eventType: bl.eventType,
            studentName: bl.student?.studentName ?? 'خوێندکار',
          });
        }
      }
      const stillOnboard = Array.from(latestByStudent.values())
        .filter((item) => item.eventType === 'BOARDED')
        .map((item) => item.studentName);
      if (stillOnboard.length > 0) {
        return res.status(409).json({
          code: 'STUDENTS_STILL_ONBOARD',
          count: stillOnboard.length,
          students: stillOnboard,
          message: 'ناتوانیت گەشتەکە کۆتایی پێبهێنیت؛ هێشتا خوێندکار لە ناو پاسدایە',
        });
      }
    }

    const coords = (endLat != null && endLng != null) ? parseCoords(endLat, endLng) : null;
    if ((endLat != null || endLng != null) && !coords) {
      return res.status(400).json({ error: 'Invalid end coordinates' });
    }

    const validLogs = trip.locationLogs.filter(
      (log) => log.accuracy == null || log.accuracy <= 100,
    );
    const MAX_REALISTIC_SPEED_KMH = 140;
    let totalMeters = 0;
    let prevLog: (typeof validLogs)[number] | null = null;
    for (const log of validLogs) {
      if (!prevLog) {
        prevLog = log;
        continue;
      }
      const segMeters = distanceMetres(
        prevLog.latitude,
        prevLog.longitude,
        log.latitude,
        log.longitude,
      );
      const dtSeconds = (log.recordedAt.getTime() - prevLog.recordedAt.getTime()) / 1000;
      if (dtSeconds <= 0) {
        if (segMeters > 50) continue; // ignore simultaneous GPS teleport jitter
      } else {
        const impliedSpeedKmh = (segMeters / 1000) / (dtSeconds / 3600);
        if (impliedSpeedKmh > MAX_REALISTIC_SPEED_KMH) continue; // ignore GPS teleport jump
      }
      totalMeters += segMeters;
      prevLog = log;
    }
    const distanceKm = parseFloat((totalMeters / 1000).toFixed(2));
    const endedAt = new Date();
    const durationMinutes = Math.max(0, Math.round((endedAt.getTime() - trip.startedAt.getTime()) / 60000));
    const lastValidLog = validLogs.length > 0 ? validLogs[validLogs.length - 1] : null;

    const updated = await prisma.transportTrip.update({
      where: { id: trip.id },
      data: {
        status: 'COMPLETED',
        endedAt,
        endLat: coords?.lat ?? lastValidLog?.latitude ?? null,
        endLng: coords?.lng ?? lastValidLog?.longitude ?? null,
        distanceKm,
        ...(notes !== undefined && { notes: notes ? String(notes).trim() : null }),
      },
      include: {
        route: true,
        vehicle: true,
      },
    });
    tripOffRouteHits.delete(trip.id);

    res.json({
      ...updated,
      durationMinutes,
      startedAtBaghdad: fmtBaghdadIso(updated.startedAt),
      endedAtBaghdad: fmtBaghdadIso(updated.endedAt),
    });
  } catch (error) {
    console.error('POST /school-transport/trips/:id/end error:', error);
    res.status(500).json({ error: 'Failed to end trip' });
  }
});

// ── TRIP DETAILS & STEP-BY-STEP PLAYBACK ─────────────────────────────────────
router.get('/trips/:id/details', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const id = String(req.params.id);
    const trip = await prisma.transportTrip.findUnique({
      where: { id },
      include: {
        vehicle: { select: { id: true, plateNumber: true, model: true, year: true } },
        route: {
          include: {
            stops: { orderBy: { orderIndex: 'asc' } },
            passengers: {
              where: { isActive: true },
              include: { stop: { select: { id: true, name: true, orderIndex: true, scheduledTime: true } } },
              orderBy: { studentName: 'asc' },
            },
          },
        },
        locationLogs: {
          orderBy: { recordedAt: 'asc' },
          select: { id: true, latitude: true, longitude: true, speed: true, accuracy: true, recordedAt: true },
        },
        boardingLogs: {
          include: {
            student: {
              select: {
                id: true,
                studentName: true,
                guardianName: true,
                guardianPhone: true,
                stopId: true,
                stop: { select: { id: true, name: true, orderIndex: true, scheduledTime: true } },
              },
            },
          },
          orderBy: { recordedAt: 'asc' },
        },
      },
    });

    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    if (!canManageTransport(req) && trip.driverEmployeeId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you may only view your own trip details' });
    }

    const driver = trip.driverEmployeeId
      ? await prisma.employee.findUnique({
          where: { id: trip.driverEmployeeId },
          select: { id: true, employeeId: true, firstName: true, lastName: true, phone: true },
        })
      : null;

    const endRef = trip.endedAt ?? new Date();
    const durationMinutes = Math.max(0, Math.round((endRef.getTime() - trip.startedAt.getTime()) / 60000));

    const stopMap = new Map((trip.route?.stops ?? []).map((s) => [s.id, s] as const));
    const boardingByStudent = new Map(trip.boardingLogs.map((b) => [b.studentId, b] as const));
    const totalStudents = trip.route?.passengers?.length ?? trip.boardingLogs.length;

    const enrichedBoardingLogs = trip.boardingLogs.map((b) => ({
      id: b.id,
      studentId: b.studentId,
      studentName: b.student.studentName,
      guardianName: b.student.guardianName,
      guardianPhone: b.student.guardianPhone,
      status: b.eventType,
      eventType: b.eventType,
      busStopId: b.busStopId,
      busStop: b.busStopId ? stopMap.get(b.busStopId) ?? b.student.stop ?? null : b.student.stop ?? null,
      note: b.note,
      recordedAt: b.recordedAt,
      updatedAt: b.updatedAt,
      recordedAtBaghdad: fmtBaghdadIso(b.recordedAt),
    }));

    const students = (trip.route?.passengers ?? []).map((p) => {
      const log = boardingByStudent.get(p.id);
      return {
        id: p.id,
        studentName: p.studentName,
        guardianName: p.guardianName,
        guardianPhone: p.guardianPhone,
        stop: p.stop,
        status: log?.eventType ?? null,
        note: log?.note ?? null,
        recordedAt: log?.recordedAt ?? null,
        recordedAtBaghdad: log ? fmtBaghdadIso(log.recordedAt) : null,
      };
    });

    res.json({
      id: trip.id,
      status: trip.status,
      startedVia: trip.startedVia,
      distanceKm: trip.distanceKm,
      durationMinutes,
      startedAt: trip.startedAt,
      endedAt: trip.endedAt,
      startedAtBaghdad: fmtBaghdadIso(trip.startedAt),
      endedAtBaghdad: fmtBaghdadIso(trip.endedAt),
      startLat: trip.startLat,
      startLng: trip.startLng,
      endLat: trip.endLat,
      endLng: trip.endLng,
      notes: trip.notes,
      vehicle: trip.vehicle,
      driver,
      route: trip.route
        ? {
            id: trip.route.id,
            name: trip.route.name,
            code: trip.route.code,
            stops: trip.route.stops,
          }
        : null,
      locationLogs: trip.locationLogs.map((l) => ({
        ...l,
        recordedAtBaghdad: fmtBaghdadIso(l.recordedAt),
      })),
      boardingLogs: enrichedBoardingLogs,
      students,
      boardingCounts: computeBoardingCounts(trip.boardingLogs, totalStudents),
    });
  } catch (error) {
    console.error('GET /school-transport/trips/:id/details error:', error);
    res.status(500).json({ error: 'Failed to load trip details' });
  }
});

// ── EXACT HISTORY & ANALYTICS ────────────────────────────────────────────────
router.get('/history', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const { routeId, vehicleId, driverEmployeeId, status, from, to } = req.query as Record<string, string>;

    const where: any = {};
    if (routeId) where.routeId = routeId;
    if (vehicleId) where.vehicleId = vehicleId;
    if (driverEmployeeId) where.driverEmployeeId = driverEmployeeId;
    if (status && ['ACTIVE', 'COMPLETED', 'CANCELLED'].includes(status.toUpperCase())) {
      where.status = status.toUpperCase();
    }

    if (from || to) {
      where.startedAt = {};
      if (from) {
        const f = new Date(from);
        if (isNaN(f.getTime())) return res.status(400).json({ error: 'Invalid from date' });
        where.startedAt.gte = baghdadDayStart(f);
      }
      if (to) {
        const t = new Date(to);
        if (isNaN(t.getTime())) return res.status(400).json({ error: 'Invalid to date' });
        where.startedAt.lt = addBaghdadDays(baghdadDayStart(t), 1);
      }
    }

    const trips = await prisma.transportTrip.findMany({
      where,
      include: {
        route: {
          select: {
            id: true,
            name: true,
            code: true,
            _count: { select: { passengers: { where: { isActive: true } } } },
          },
        },
        vehicle: { select: { id: true, plateNumber: true, model: true } },
        locationLogs: { orderBy: { recordedAt: 'asc' } },
        boardingLogs: {
          include: { student: { select: { id: true, studentName: true, guardianName: true, guardianPhone: true } } },
          orderBy: { recordedAt: 'asc' },
        },
      },
      orderBy: { startedAt: 'desc' },
      take: 200,
    });

    const driverIds = Array.from(
      new Set(trips.map(t => t.driverEmployeeId).filter((id): id is string => Boolean(id))),
    );
    const drivers = driverIds.length > 0
      ? await prisma.employee.findMany({
          where: { id: { in: driverIds } },
          select: { id: true, employeeId: true, firstName: true, lastName: true, phone: true },
        })
      : [];
    const driverMap = new Map(drivers.map(d => [d.id, d]));

    let totalDistanceKm = 0;
    let totalDurationMinutes = 0;
    let totalBoardings = 0;
    let activeTrips = 0;
    let completedTrips = 0;

    const enriched = trips.map((t) => {
      const endRef = t.endedAt ?? new Date();
      const durationMinutes = Math.max(0, Math.round((endRef.getTime() - t.startedAt.getTime()) / 60000));
      const boardedCount = t.boardingLogs.filter(b => b.eventType === 'BOARDED').length;
      const droppedCount = t.boardingLogs.filter(b => b.eventType === 'DROPPED' || b.eventType === 'DROPPED_OFF').length;
      const absentCount = t.boardingLogs.filter(b => b.eventType === 'ABSENT').length;
      const routeStudentCount = t.route?._count?.passengers ?? 0;
      const boardingCounts = computeBoardingCounts(t.boardingLogs, routeStudentCount);

      totalDistanceKm += t.distanceKm || 0;
      totalDurationMinutes += durationMinutes;
      totalBoardings += boardedCount;
      if (t.status === 'ACTIVE') activeTrips++;
      if (t.status === 'COMPLETED') completedTrips++;

      const driver = t.driverEmployeeId ? driverMap.get(t.driverEmployeeId) ?? null : null;

      return {
        ...t,
        driver,
        durationMinutes,
        boardedCount,
        droppedCount,
        absentCount,
        boardingCounts,
        startedAtBaghdad: fmtBaghdadIso(t.startedAt),
        endedAtBaghdad: fmtBaghdadIso(t.endedAt),
        locationLogs: t.locationLogs.map(l => ({
          ...l,
          recordedAtBaghdad: fmtBaghdadIso(l.recordedAt),
        })),
        boardingLogs: t.boardingLogs.map(b => ({
          ...b,
          recordedAtBaghdad: fmtBaghdadIso(b.recordedAt),
        })),
      };
    });

    res.json({
      trips: enriched,
      summary: {
        totalTrips: enriched.length,
        activeTrips,
        completedTrips,
        totalDistanceKm: parseFloat(totalDistanceKm.toFixed(2)),
        totalDurationMinutes,
        totalBoardings,
      },
    });
  } catch (error) {
    console.error('GET /school-transport/history error:', error);
    res.status(500).json({ error: 'Failed to load trip history' });
  }
});

// ── DRIVER REWARDS & RECORDS ─────────────────────────────────────────────────
router.get('/rewards', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const driverEmployeeId = typeof req.query.driverEmployeeId === 'string' ? req.query.driverEmployeeId.trim() : '';

    const [rewards, completedTrips] = await Promise.all([
      prisma.driverReward.findMany({
        where: driverEmployeeId ? { driverEmployeeId } : undefined,
        orderBy: { awardedAt: 'desc' },
        take: 200,
      }),
      prisma.transportTrip.findMany({
        where: {
          status: 'COMPLETED',
          ...(driverEmployeeId ? { driverEmployeeId } : {}),
        },
        select: { driverEmployeeId: true, distanceKm: true, startedAt: true, endedAt: true },
      }),
    ]);

    const summaryByDriver = new Map<string, {
      driverEmployeeId: string;
      driverName: string;
      completedTrips: number;
      totalDistanceKm: number;
      totalRewardAmount: number;
      rewardCount: number;
    }>();

    for (const r of rewards) {
      const key = r.driverEmployeeId || `name:${r.driverName}`;
      const cur = summaryByDriver.get(key) || {
        driverEmployeeId: r.driverEmployeeId || '',
        driverName: r.driverName,
        completedTrips: 0,
        totalDistanceKm: 0,
        totalRewardAmount: 0,
        rewardCount: 0,
      };
      cur.totalRewardAmount += Number(r.amount || 0);
      cur.rewardCount += 1;
      summaryByDriver.set(key, cur);
    }

    const tripDriverIds = Array.from(
      new Set(completedTrips.map(t => t.driverEmployeeId).filter((id): id is string => Boolean(id))),
    );
    const driverEmps = tripDriverIds.length > 0
      ? await prisma.employee.findMany({
          where: { id: { in: tripDriverIds } },
          select: { id: true, firstName: true, lastName: true },
        })
      : [];
    const empNameMap = new Map(driverEmps.map(e => [e.id, `${e.firstName} ${e.lastName}`]));

    for (const t of completedTrips) {
      if (!t.driverEmployeeId) continue;
      const cur = summaryByDriver.get(t.driverEmployeeId) || {
        driverEmployeeId: t.driverEmployeeId,
        driverName: empNameMap.get(t.driverEmployeeId) || 'شۆفێر',
        completedTrips: 0,
        totalDistanceKm: 0,
        totalRewardAmount: 0,
        rewardCount: 0,
      };
      cur.completedTrips += 1;
      cur.totalDistanceKm = parseFloat((cur.totalDistanceKm + (t.distanceKm || 0)).toFixed(2));
      summaryByDriver.set(t.driverEmployeeId, cur);
    }

    res.json({
      rewards: rewards.map(r => ({
        ...r,
        amount: Number(r.amount),
        awardedAtBaghdad: fmtBaghdadIso(r.awardedAt),
      })),
      driverSummaries: Array.from(summaryByDriver.values()),
    });
  } catch (error) {
    console.error('GET /school-transport/rewards error:', error);
    res.status(500).json({ error: 'Failed to load driver rewards' });
  }
});

router.post('/rewards', async (req: Request, res: Response) => {
  if (!canManageTransport(req)) {
    return res.status(403).json({ error: 'Forbidden: Admin or HR required' });
  }
  try {
    const { driverEmployeeId, driverName, tripId, amount, reason, syncToPayrollBonus } = req.body;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ error: 'Reward amount must be greater than 0' });
    }
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'Reason is required' });
    }

    const cleanDriverId = driverEmployeeId ? String(driverEmployeeId).trim() : null;
    let resolvedDriverName = driverName ? String(driverName).trim() : '';

    if (cleanDriverId && !resolvedDriverName) {
      const emp = await prisma.employee.findUnique({
        where: { id: cleanDriverId },
        select: { firstName: true, lastName: true },
      });
      if (!emp) return res.status(404).json({ error: 'Driver employee not found' });
      resolvedDriverName = `${emp.firstName} ${emp.lastName}`;
    }

    if (!resolvedDriverName) {
      return res.status(400).json({ error: 'driverEmployeeId or driverName is required' });
    }

    const now = new Date();
    const reward = await prisma.$transaction(async (tx) => {
      const created = await tx.driverReward.create({
        data: {
          driverEmployeeId: cleanDriverId,
          driverName: resolvedDriverName,
          tripId: tripId ? String(tripId).trim() : null,
          amount: numericAmount,
          reason: String(reason).trim(),
          awardedBy: req.user?.name || req.user?.email || 'Admin',
          awardedAt: now,
        },
      });

      if (syncToPayrollBonus && cleanDriverId) {
        const baghdadKey = baghdadDateKey(now);
        const [y, m] = baghdadKey.split('-').map(Number);
        await tx.bonus.create({
          data: {
            employeeId: cleanDriverId,
            amount: numericAmount,
            reason: `خەڵاتی شۆفێر: ${String(reason).trim()}`,
            date: baghdadDayStart(now),
            periodMonth: m,
            periodYear: y,
          },
        });
      }

      return created;
    });

    res.status(201).json({
      ...reward,
      amount: Number(reward.amount),
      awardedAtBaghdad: fmtBaghdadIso(reward.awardedAt),
    });
  } catch (error) {
    console.error('POST /school-transport/rewards error:', error);
    res.status(500).json({ error: 'Failed to award driver reward' });
  }
});

// ── TRANSPORT ALERTS & HISTORY ───────────────────────────────────────────────
router.get('/alerts', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const { type, routeId, vehicleId, unreadOnly, from, to } = req.query as Record<string, string>;
    const where: any = {};
    if (type && (type === 'OFF_ROUTE' || type === 'SIGNAL_LOST')) {
      where.type = type;
    }
    if (routeId) where.routeId = routeId;
    if (vehicleId) where.vehicleId = vehicleId;
    if (unreadOnly === 'true' || unreadOnly === '1') where.isRead = false;

    if (from || to) {
      where.createdAt = {};
      if (from) {
        const f = new Date(from);
        if (isNaN(f.getTime())) return res.status(400).json({ error: 'Invalid from date' });
        where.createdAt.gte = baghdadDayStart(f);
      }
      if (to) {
        const t = new Date(to);
        if (isNaN(t.getTime())) return res.status(400).json({ error: 'Invalid to date' });
        where.createdAt.lt = addBaghdadDays(baghdadDayStart(t), 1);
      }
    }

    const [alerts, unreadCount] = await Promise.all([
      prisma.transportAlert.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
      prisma.transportAlert.count({ where: { isRead: false } }),
    ]);

    const vehicleIds = Array.from(new Set(alerts.map((a) => a.vehicleId).filter(Boolean)));
    const routeIds = Array.from(new Set(alerts.map((a) => a.routeId).filter((id): id is string => Boolean(id))));

    const [vehicles, routes] = await Promise.all([
      vehicleIds.length > 0
        ? prisma.vehicle.findMany({
            where: { id: { in: vehicleIds } },
            select: { id: true, plateNumber: true, model: true },
          })
        : Promise.resolve([] as Array<{ id: string; plateNumber: string; model: string }>),
      routeIds.length > 0
        ? prisma.schoolRoute.findMany({
            where: { id: { in: routeIds } },
            select: {
              id: true,
              name: true,
              code: true,
              stops: { orderBy: { orderIndex: 'asc' }, select: { id: true, name: true, latitude: true, longitude: true, radiusMeters: true } },
            },
          })
        : Promise.resolve([] as Array<{
            id: string;
            name: string;
            code: string;
            stops: Array<{ id: string; name: string; latitude: number; longitude: number; radiusMeters: number }>;
          }>),
    ]);

    const vehicleMap = new Map(vehicles.map((v) => [v.id, v] as const));
    const routeMap = new Map(routes.map((r) => [r.id, r] as const));

    res.json({
      alerts: alerts.map((a) => ({
        ...a,
        vehicle: vehicleMap.get(a.vehicleId) ?? null,
        route: a.routeId ? routeMap.get(a.routeId) ?? null : null,
        createdAtBaghdad: fmtBaghdadIso(a.createdAt),
        resolvedAtBaghdad: fmtBaghdadIso(a.resolvedAt),
      })),
      unreadCount,
    });
  } catch (error) {
    console.error('GET /school-transport/alerts error:', error);
    res.status(500).json({ error: 'Failed to load transport alerts' });
  }
});

router.patch('/alerts/read-all', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const result = await prisma.transportAlert.updateMany({
      where: { isRead: false },
      data: { isRead: true },
    });
    res.json({ updatedCount: result.count });
  } catch (error) {
    console.error('PATCH /school-transport/alerts/read-all error:', error);
    res.status(500).json({ error: 'Failed to mark alerts as read' });
  }
});

router.patch('/alerts/:id/read', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const updated = await prisma.transportAlert.update({
      where: { id: String(req.params.id) },
      data: { isRead: true },
    });
    res.json(updated);
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Alert not found' });
    console.error('PATCH /school-transport/alerts/:id/read error:', error);
    res.status(500).json({ error: 'Failed to mark alert as read' });
  }
});

export default router;
