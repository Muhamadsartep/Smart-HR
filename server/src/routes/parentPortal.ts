import { Router, Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { StudentStatus } from '@prisma/client';
import prisma from '../prisma.js';
import { ensureStudentsSchema } from '../lib/ensureStudents.js';
import { getVapidPublicKey, normalizeIraqPhone } from '../lib/parentWebPush.js';
import { ATTENDANCE_TIMEZONE, baghdadDateKey } from '../businessLogic.js';

const router = Router();

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is not set.');
}

interface ParentContext {
  guardianPhone: string;
  tenantId: string;
}

declare global {
  namespace Express {
    interface Request {
      parent?: ParentContext;
    }
  }
}

// Simple in-memory rate limiter for /login: max 10 attempts per IP per 15 minutes
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function parentLoginRateLimit(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = loginAttempts.get(ip);

  if (!entry || now >= entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return next();
  }

  if (entry.count >= LOGIN_MAX_ATTEMPTS) {
    return res.status(429).json({
      message: 'ژمارەی هەوڵەکان زۆر بوون. تکایە دوای ١٥ خولەک دووبارە هەوڵبدەرەوە.',
    });
  }

  entry.count += 1;
  return next();
}

// Strict Parent JWT middleware — ONLY accepts role === 'PARENT'
function requireParentAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ message: 'تکایە سەرەتا بچۆرە ژوورەوە', code: 'NO_PARENT_TOKEN' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET!) as any;
    if (payload?.role !== 'PARENT' || !payload?.guardianPhone) {
      return res.status(403).json({ message: 'دەسەڵات ڕەتکرایەوە', code: 'INVALID_PARENT_ROLE' });
    }
    req.parent = {
      guardianPhone: String(payload.guardianPhone),
      tenantId: String(payload.tenantId || 'default'),
    };
    return next();
  } catch {
    return res.status(401).json({ message: 'تۆکن بەسەرچووە، تکایە دووبارە بچۆرە ژوورەوە', code: 'INVALID_PARENT_TOKEN' });
  }
}

function computeHeadingDeg(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const y = Math.sin(toRad(toLng - fromLng)) * Math.cos(toRad(toLat));
  const x =
    Math.cos(toRad(fromLat)) * Math.sin(toRad(toLat)) -
    Math.sin(toRad(fromLat)) * Math.cos(toRad(toLat)) * Math.cos(toRad(toLng - fromLng));
  return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
}

// ── POST /api/parent/login ───────────────────────────────────────────────────
router.post('/login', parentLoginRateLimit, async (req: Request, res: Response) => {
  try {
    await ensureStudentsSchema();
    const { phone, studentCode } = req.body || {};
    const normalizedPhone = normalizeIraqPhone(phone);
    const cleanCode = typeof studentCode === 'string' || typeof studentCode === 'number'
      ? String(studentCode).trim()
      : '';

    if (!normalizedPhone || !cleanCode) {
      return res.status(401).json({ message: 'ژمارەی تەلەفۆن یان کۆدی خوێندکار هەڵەیە' });
    }

    const candidates = await prisma.student.findMany({
      where: {
        status: StudentStatus.ACTIVE,
        OR: [
          { studentCode: { equals: cleanCode, mode: 'insensitive' } },
          { biometricEnrollId: { equals: cleanCode, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        tenantId: true,
        guardianPhone: true,
        secondaryPhone: true,
      },
    });

    const match = candidates.find(
      (s) =>
        normalizeIraqPhone(s.guardianPhone) === normalizedPhone ||
        normalizeIraqPhone(s.secondaryPhone) === normalizedPhone,
    );

    if (!match) {
      return res.status(401).json({ message: 'ژمارەی تەلەفۆن یان کۆدی خوێندکار هەڵەیە' });
    }

    const token = jwt.sign(
      {
        role: 'PARENT',
        guardianPhone: normalizedPhone,
        tenantId: match.tenantId || 'default',
      },
      JWT_SECRET!,
      { expiresIn: '180d' },
    );

    return res.json({ token, guardianPhone: normalizedPhone });
  } catch (error) {
    console.error('POST /api/parent/login error:', error);
    return res.status(500).json({ message: 'هەڵەیەک ڕوویدا لە چوونەژوورەوە' });
  }
});

// ── GET /api/parent/children ─────────────────────────────────────────────────
router.get('/children', requireParentAuth, async (req: Request, res: Response) => {
  try {
    await ensureStudentsSchema();
    const { guardianPhone, tenantId } = req.parent!;
    const todayKey = baghdadDateKey(new Date());
    const todayStartUtc = new Date(`${todayKey}T00:00:00+03:00`);
    const todayEndUtc = new Date(`${todayKey}T23:59:59.999+03:00`);

    const allActiveStudents = await prisma.student.findMany({
      where: { tenantId, status: StudentStatus.ACTIVE },
      include: {
        schoolClass: { select: { id: true, name: true, section: true } },
        transportPassenger: {
          include: {
            route: {
              include: {
                vehicle: {
                  select: {
                    id: true,
                    model: true,
                    plateNumber: true,
                    currentLatitude: true,
                    currentLongitude: true,
                    lastLocationUpdate: true,
                  },
                },
              },
            },
            stop: {
              select: { id: true, name: true, latitude: true, longitude: true },
            },
          },
        },
      },
      orderBy: { fullName: 'asc' },
    });

    const myChildren = allActiveStudents.filter(
      (s) =>
        normalizeIraqPhone(s.guardianPhone) === guardianPhone ||
        normalizeIraqPhone(s.secondaryPhone) === guardianPhone,
    );

    const passengerIds = myChildren
      .map((c) => c.transportPassenger?.id)
      .filter((id): id is string => Boolean(id));
    const routeIds = Array.from(
      new Set(
        myChildren
          .map((c) => c.transportPassenger?.routeId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const vehicleIds = Array.from(
      new Set(
        myChildren
          .map((c) => c.transportPassenger?.route?.vehicleId)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const [activeTrips, todayBoardingLogs] = await Promise.all([
      routeIds.length > 0 || vehicleIds.length > 0
        ? prisma.transportTrip.findMany({
            where: {
              status: 'ACTIVE',
              OR: [
                ...(routeIds.length > 0 ? [{ routeId: { in: routeIds } }] : []),
                ...(vehicleIds.length > 0 ? [{ vehicleId: { in: vehicleIds } }] : []),
              ],
            },
            include: {
              vehicle: {
                select: {
                  id: true,
                  currentLatitude: true,
                  currentLongitude: true,
                  lastLocationUpdate: true,
                },
              },
              locationLogs: {
                orderBy: { recordedAt: 'desc' },
                take: 2,
                select: { latitude: true, longitude: true, recordedAt: true },
              },
            },
            orderBy: { startedAt: 'desc' },
          })
        : Promise.resolve([]),
      passengerIds.length > 0
        ? prisma.transportBoardingLog.findMany({
            where: {
              studentId: { in: passengerIds },
              recordedAt: { gte: todayStartUtc, lte: todayEndUtc },
            },
            orderBy: { recordedAt: 'desc' },
          })
        : Promise.resolve([]),
    ]);

    const activeByRoute = new Map<string, (typeof activeTrips)[number]>();
    const activeByVehicle = new Map<string, (typeof activeTrips)[number]>();
    for (const trip of activeTrips) {
      if (trip.routeId && !activeByRoute.has(trip.routeId)) activeByRoute.set(trip.routeId, trip);
      if (trip.vehicleId && !activeByVehicle.has(trip.vehicleId)) activeByVehicle.set(trip.vehicleId, trip);
    }

    const latestLogByPassenger = new Map<string, (typeof todayBoardingLogs)[number]>();
    const logsByPassenger = new Map<string, Array<(typeof todayBoardingLogs)[number]>>();
    for (const log of todayBoardingLogs) {
      if (!latestLogByPassenger.has(log.studentId)) {
        latestLogByPassenger.set(log.studentId, log);
      }
      const bucket = logsByPassenger.get(log.studentId);
      if (bucket) bucket.push(log);
      else logsByPassenger.set(log.studentId, [log]);
    }

    const isValidCoord = (lat: unknown, lng: unknown): lat is number =>
      typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng);

    const children = myChildren.map((child) => {
      const passenger = child.transportPassenger;
      const route = passenger?.route ?? null;
      const stop = passenger?.stop ?? null;
      const trip = route
        ? activeByRoute.get(route.id) ?? (route.vehicleId ? activeByVehicle.get(route.vehicleId) ?? null : null)
        : null;

      const latestLog = passenger ? latestLogByPassenger.get(passenger.id) ?? null : null;
      const passengerLogs = passenger ? logsByPassenger.get(passenger.id) ?? [] : [];
      let todayStatus: 'WAITING' | 'BOARDED' | 'ALIGHTED' | 'ABSENT' = 'WAITING';
      if (latestLog) {
        if (latestLog.eventType === 'BOARDED') todayStatus = 'BOARDED';
        else if (latestLog.eventType === 'DROPPED_OFF' || latestLog.eventType === 'DROPPED') {
          todayStatus = 'ALIGHTED';
        } else if (latestLog.eventType === 'ABSENT') todayStatus = 'ABSENT';
      }

      const rawEvents: Array<{ status: 'BOARDED' | 'ALIGHTED'; lat: number; lng: number; at: string }> = [];
      for (const log of passengerLogs) {
        if (log.eventType === 'BOARDED') {
          const lat = isValidCoord(log.lat, log.lng) ? log.lat : log.boardedLat;
          const lng = isValidCoord(log.lat, log.lng) ? log.lng : log.boardedLng;
          if (isValidCoord(lat, lng)) {
            rawEvents.push({
              status: 'BOARDED',
              lat: lat!,
              lng: lng!,
              at: (log.boardedAt ?? log.recordedAt).toISOString(),
            });
          }
        } else if (log.eventType === 'DROPPED_OFF' || log.eventType === 'DROPPED') {
          if (log.boardedAt && isValidCoord(log.boardedLat, log.boardedLng)) {
            rawEvents.push({
              status: 'BOARDED',
              lat: log.boardedLat!,
              lng: log.boardedLng!,
              at: log.boardedAt.toISOString(),
            });
          }
          if (isValidCoord(log.lat, log.lng)) {
            rawEvents.push({
              status: 'ALIGHTED',
              lat: log.lat!,
              lng: log.lng!,
              at: log.recordedAt.toISOString(),
            });
          }
        }
      }

      rawEvents.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
      const seenEventKeys = new Set<string>();
      const todayEvents = rawEvents.filter((ev) => {
        const key = `${ev.status}:${ev.at}`;
        if (seenEventKeys.has(key)) return false;
        seenEventKeys.add(key);
        return true;
      });
      const lastEventLocation = todayEvents.length > 0 ? todayEvents[todayEvents.length - 1] : null;

      let activeTripPayload: {
        isLive: boolean;
        lat: number | null;
        lng: number | null;
        heading: number | null;
        updatedAt: string | null;
      } | null = null;

      if (trip) {
        const lastLog = trip.locationLogs[0] ?? null;
        const prevLog = trip.locationLogs[1] ?? null;
        const lat = lastLog?.latitude ?? trip.vehicle?.currentLatitude ?? null;
        const lng = lastLog?.longitude ?? trip.vehicle?.currentLongitude ?? null;
        const updatedAtDate = lastLog?.recordedAt ?? trip.vehicle?.lastLocationUpdate ?? trip.startedAt;
        const heading =
          lastLog &&
          prevLog &&
          (Math.abs(lastLog.latitude - prevLog.latitude) > 1e-6 ||
            Math.abs(lastLog.longitude - prevLog.longitude) > 1e-6)
            ? computeHeadingDeg(prevLog.latitude, prevLog.longitude, lastLog.latitude, lastLog.longitude)
            : null;
        activeTripPayload = {
          isLive: true,
          lat,
          lng,
          heading,
          updatedAt: updatedAtDate ? updatedAtDate.toISOString() : null,
        };
      }

      const lastEventAt = latestLog
        ? latestLog.recordedAt.toLocaleTimeString('en-GB', {
            timeZone: ATTENDANCE_TIMEZONE,
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })
        : null;

      return {
        id: child.id,
        fullName: child.fullName,
        studentCode: child.studentCode,
        className: `${child.schoolClass.name} (${child.schoolClass.section})`,
        route: route
          ? {
              id: route.id,
              name: route.name,
              busModel: route.vehicle?.model ?? null,
              busPlate: route.vehicle?.plateNumber ?? null,
              driverName: route.driverName ?? null,
            }
          : null,
        stop: stop
          ? {
              name: stop.name,
              lat: stop.latitude,
              lng: stop.longitude,
            }
          : null,
        todayStatus,
        lastEventAt,
        todayEvents,
        lastEventLocation,
        activeTrip: activeTripPayload,
      };
    });

    return res.json({
      guardianPhone,
      vapidPublicKey: getVapidPublicKey(),
      children,
    });
  } catch (error) {
    console.error('GET /api/parent/children error:', error);
    return res.status(500).json({ message: 'هەڵەیەک ڕوویدا لە هێنانی زانیاری خوێندکاران' });
  }
});

// ── POST /api/parent/subscribe ───────────────────────────────────────────────
router.post('/subscribe', requireParentAuth, async (req: Request, res: Response) => {
  try {
    await ensureStudentsSchema();
    const { endpoint, p256dh, auth, keys } = req.body || {};
    const resolvedEndpoint = typeof endpoint === 'string' ? endpoint.trim() : '';
    const resolvedP256dh = typeof (p256dh ?? keys?.p256dh) === 'string'
      ? String(p256dh ?? keys?.p256dh).trim()
      : '';
    const resolvedAuth = typeof (auth ?? keys?.auth) === 'string'
      ? String(auth ?? keys?.auth).trim()
      : '';

    if (!resolvedEndpoint || !resolvedP256dh || !resolvedAuth) {
      return res.status(400).json({ message: 'زانیاری نۆتیفیکەیشن ناتەواوە' });
    }

    const sub = await prisma.parentPushSubscription.upsert({
      where: { endpoint: resolvedEndpoint },
      update: {
        guardianPhone: req.parent!.guardianPhone,
        p256dh: resolvedP256dh,
        auth: resolvedAuth,
      },
      create: {
        guardianPhone: req.parent!.guardianPhone,
        endpoint: resolvedEndpoint,
        p256dh: resolvedP256dh,
        auth: resolvedAuth,
      },
    });

    return res.status(201).json({ ok: true, id: sub.id });
  } catch (error) {
    console.error('POST /api/parent/subscribe error:', error);
    return res.status(500).json({ message: 'هەڵەیەک ڕوویدا لە تۆمارکردنی نۆتیفیکەیشن' });
  }
});

export default router;
