import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { isHrManager, isStrictAdmin } from '../middleware/rbac.js';
import { ensureSchoolTransportSchema } from '../lib/ensureSchoolTransport.js';
import { distanceMetres } from '../lib/haversine.js';
import { addBaghdadDays, baghdadDateKey, baghdadDayStart } from '../businessLogic.js';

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
    req.user?.canDriveFleet === true ||
    req.user?.customPermissions?.['page:school-transport'] === true
  );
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

router.use(async (_req: Request, _res: Response, next) => {
  await ensureSchoolTransportSchema();
  next();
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
      where: { isActive: true, status: { not: 'SUSPENDED' }, canDriveFleet: true },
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
    const { name, code, vehicleId, driverEmployeeId, driverName, driverPhone, isActive } = req.body;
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

    const route = await prisma.schoolRoute.create({
      data: {
        name: String(name).trim(),
        code: String(code).trim().toUpperCase(),
        vehicleId: vehicleId ? String(vehicleId).trim() : null,
        driverEmployeeId: cleanDriverId,
        driverName: resolvedDriverName,
        driverPhone: resolvedDriverPhone,
        isActive: isActive !== false,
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
    const { name, code, vehicleId, driverEmployeeId, driverName, driverPhone, isActive } = req.body;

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
    const { name, latitude, longitude, orderIndex, scheduledTime } = req.body;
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
    const { name, latitude, longitude, orderIndex, scheduledTime } = req.body;
    const coords = (latitude !== undefined || longitude !== undefined) ? parseCoords(latitude, longitude) : undefined;
    if ((latitude !== undefined || longitude !== undefined) && !coords) {
      return res.status(400).json({ error: 'Invalid latitude/longitude' });
    }

    const updated = await prisma.busStop.update({
      where: { id },
      data: {
        ...(name !== undefined && { name: String(name).trim() }),
        ...(coords && { latitude: coords.lat, longitude: coords.lng }),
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
  } catch (error) {
    console.error('POST /school-transport/trips/start error:', error);
    res.status(500).json({ error: 'Failed to start trip' });
  }
});

router.post('/trips/:id/location', async (req: Request, res: Response) => {
  if (!canAccessTransport(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    const id = String(req.params.id);
    const { latitude, longitude, speed } = req.body;
    const coords = parseCoords(latitude, longitude);
    if (!coords) {
      return res.status(400).json({ error: 'Valid latitude (-90..90) and longitude (-180..180) are required' });
    }
    const parsedSpeed = speed != null && Number.isFinite(Number(speed)) && Number(speed) >= 0
      ? Number(speed)
      : null;

    const trip = await prisma.transportTrip.findUnique({ where: { id } });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    if (trip.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'Trip is not active' });
    }

    if (!canManageTransport(req) && trip.driverEmployeeId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you may only update your own trip' });
    }

    const now = new Date();
    const [log] = await prisma.$transaction([
      prisma.transportLocationLog.create({
        data: {
          tripId: trip.id,
          vehicleId: trip.vehicleId,
          latitude: coords.lat,
          longitude: coords.lng,
          speed: parsedSpeed,
          recordedAt: now,
        },
      }),
      prisma.vehicle.update({
        where: { id: trip.vehicleId },
        data: {
          currentLatitude: coords.lat,
          currentLongitude: coords.lng,
          lastLocationUpdate: now,
        },
      }),
    ]);

    res.status(201).json(log);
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
    const { studentId, eventType } = req.body;
    const upperEvent = String(eventType || '').toUpperCase();
    if (!studentId || (upperEvent !== 'BOARDED' && upperEvent !== 'DROPPED')) {
      return res.status(400).json({ error: 'studentId and eventType (BOARDED | DROPPED) are required' });
    }

    const [trip, student] = await Promise.all([
      prisma.transportTrip.findUnique({ where: { id } }),
      prisma.studentPassenger.findUnique({ where: { id: String(studentId) } }),
    ]);
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    if (trip.status !== 'ACTIVE') return res.status(400).json({ error: 'Trip is not active' });
    if (!student) return res.status(404).json({ error: 'Student not found' });

    if (!canManageTransport(req) && trip.driverEmployeeId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const log = await prisma.transportBoardingLog.create({
      data: {
        tripId: trip.id,
        studentId: student.id,
        eventType: upperEvent as 'BOARDED' | 'DROPPED',
        recordedAt: new Date(),
      },
      include: { student: true },
    });
    res.status(201).json(log);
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
      },
    });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });
    if (trip.status !== 'ACTIVE') return res.status(400).json({ error: 'Trip is already closed' });

    if (!canManageTransport(req) && trip.driverEmployeeId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you may only end your own trip' });
    }

    const coords = (endLat != null && endLng != null) ? parseCoords(endLat, endLng) : null;
    if ((endLat != null || endLng != null) && !coords) {
      return res.status(400).json({ error: 'Invalid end coordinates' });
    }

    const points: Array<{ lat: number; lng: number }> = [];
    if (trip.startLat != null && trip.startLng != null) {
      points.push({ lat: trip.startLat, lng: trip.startLng });
    }
    for (const log of trip.locationLogs) {
      points.push({ lat: log.latitude, lng: log.longitude });
    }
    if (coords) {
      points.push({ lat: coords.lat, lng: coords.lng });
    }

    let totalMeters = 0;
    for (let i = 1; i < points.length; i++) {
      totalMeters += distanceMetres(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
    }
    const distanceKm = parseFloat((totalMeters / 1000).toFixed(2));
    const endedAt = new Date();
    const durationMinutes = Math.max(0, Math.round((endedAt.getTime() - trip.startedAt.getTime()) / 60000));

    const updated = await prisma.transportTrip.update({
      where: { id: trip.id },
      data: {
        status: 'COMPLETED',
        endedAt,
        endLat: coords?.lat ?? (points.length > 0 ? points[points.length - 1].lat : null),
        endLng: coords?.lng ?? (points.length > 0 ? points[points.length - 1].lng : null),
        distanceKm,
        ...(notes !== undefined && { notes: notes ? String(notes).trim() : null }),
      },
      include: {
        route: true,
        vehicle: true,
      },
    });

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
        route: { select: { id: true, name: true, code: true } },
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
      const droppedCount = t.boardingLogs.filter(b => b.eventType === 'DROPPED').length;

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

export default router;
