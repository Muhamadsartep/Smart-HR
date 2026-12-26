import { Router, Request, Response, NextFunction } from 'express';
import { StudentStatus } from '@prisma/client';
import prisma from '../prisma.js';
import { isDriverRole, isHrManager, isStrictAdmin } from '../middleware/rbac.js';
import {
  ATTENDANCE_TIMEZONE,
  addBaghdadDays,
  baghdadDateKey,
  baghdadDayStart,
} from '../businessLogic.js';
import { ensureStudentsSchema } from '../lib/ensureStudents.js';

const router = Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;
const DEDUPE_MS = 60 * 1000;
const MAX_RANGE_DAYS = 31;
// Default Baghdad wall-clock late threshold for students: 08:15 AM
const DEFAULT_LATE_CUTOFF_MINUTES = 8 * 60 + 15;

function resolveTenantId(req: Request): string {
  return (req.user as any)?.tenantId || 'default';
}

function canViewStudentAttendance(req: Request): boolean {
  if (isDriverRole(req)) return false;
  const roleName = (req.user?.roleName || req.user?.role || '').toUpperCase();
  const isAccounting = roleName === 'ACCOUNTING' || roleName === 'ACCOUNTANT';
  return (
    isStrictAdmin(req) ||
    isHrManager(req) ||
    isAccounting ||
    req.user?.customPermissions?.['page:students'] === true ||
    req.user?.customPermissions?.['page:student_attendance'] === true ||
    req.user?.customPermissions?.['action:students:manage'] === true
  );
}

function canManageStudentAttendance(req: Request): boolean {
  if (isDriverRole(req)) return false;
  return (
    isStrictAdmin(req) ||
    isHrManager(req) ||
    req.user?.customPermissions?.['action:students:manage'] === true ||
    req.user?.customPermissions?.['page:student_attendance'] === true ||
    req.user?.customPermissions?.['page:students'] === true
  );
}

function requireStudentAttendanceAccess(req: Request, res: Response, next: NextFunction) {
  if (isDriverRole(req)) {
    return res.status(403).json({
      error: 'Forbidden: DRIVER accounts cannot access student attendance.',
      code: 'DRIVER_RESTRICTED',
    });
  }
  if (canViewStudentAttendance(req)) return next();
  return res.status(403).json({ error: 'Forbidden: student attendance access required.' });
}

function baghdadWallMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: ATTENDANCE_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return (hh === 24 ? 0 : hh) * 60 + mm;
}

function parseBaghdadDateKey(raw: unknown, fallbackKey: string): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return DATE_RE.test(s) ? s : fallbackKey;
}

function buildDateKeys(startKey: string, endKey: string): string[] {
  const start = new Date(`${startKey}T00:00:00.000Z`);
  const end = new Date(`${endKey}T00:00:00.000Z`);
  if (start.getTime() > end.getTime()) return [startKey];

  const keys: string[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor.getTime() <= end.getTime() && guard < MAX_RANGE_DAYS) {
    keys.push(baghdadDateKey(cursor));
    cursor = addBaghdadDays(cursor, 1);
    guard++;
  }
  return keys;
}

function parseTimeOnBaghdadDate(raw: unknown, dateKey: string): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const s = String(raw).trim();
  if (!s) return null;

  const tm = TIME_RE.exec(s);
  if (tm) {
    const h = Number(tm[1]);
    const m = Number(tm[2]);
    const sec = Number(tm[3] ?? '0');
    if (h < 0 || h > 23 || m < 0 || m > 59 || sec < 0 || sec > 59) return null;
    const hh = String(h).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    const ss = String(sec).padStart(2, '0');
    return new Date(`${dateKey}T${hh}:${mm}:${ss}+03:00`);
  }

  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function dedupePunches60s<T extends { punchTime: Date }>(punches: T[]): T[] {
  if (punches.length <= 1) return punches;
  const sorted = [...punches].sort((a, b) => a.punchTime.getTime() - b.punchTime.getTime());
  const out: T[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1];
    if (sorted[i].punchTime.getTime() - prev.punchTime.getTime() >= DEDUPE_MS) {
      out.push(sorted[i]);
    }
  }
  return out;
}

function normalizeStatus(raw: unknown): 'PRESENT' | 'LATE' | 'ABSENT' {
  const s = String(raw || 'PRESENT').toUpperCase().trim();
  if (s === 'LATE') return 'LATE';
  if (s === 'ABSENT') return 'ABSENT';
  return 'PRESENT';
}

router.use(requireStudentAttendanceAccess);

// ── GET /api/students/attendance ─────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    await ensureStudentsSchema();
    const tenantId = resolveTenantId(req);
    const todayKey = baghdadDateKey(new Date());

    let startDate = parseBaghdadDateKey(req.query.startDate, todayKey);
    let endDate = parseBaghdadDateKey(
      req.query.endDate,
      req.query.startDate ? startDate : todayKey,
    );
    if (startDate > endDate) {
      const tmp = startDate;
      startDate = endDate;
      endDate = tmp;
    }

    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    const statusFilter = String(req.query.status || 'ALL').toUpperCase().trim();
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const pageRaw = Number.parseInt(String(req.query.page ?? '1'), 10);
    const limitRaw = Number.parseInt(String(req.query.limit ?? '25'), 10);
    const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(200, limitRaw)) : 25;

    const dateKeys = buildDateKeys(startDate, endDate);
    const effectiveEndDate = dateKeys[dateKeys.length - 1] ?? startDate;
    const rangeStartUtc = new Date(`${startDate}T00:00:00+03:00`);
    const rangeEndUtc = new Date(`${effectiveEndDate}T23:59:59.999+03:00`);
    const dbDateStart = new Date(`${startDate}T00:00:00.000Z`);
    const dbDateEnd = new Date(`${effectiveEndDate}T00:00:00.000Z`);

    const [students, classes] = await Promise.all([
      prisma.student.findMany({
        where: {
          tenantId,
          status: StudentStatus.ACTIVE,
          ...(classId ? { classId } : {}),
          ...(search
            ? {
                OR: [
                  { fullName: { contains: search, mode: 'insensitive' } },
                  { studentCode: { contains: search, mode: 'insensitive' } },
                  { biometricEnrollId: { contains: search, mode: 'insensitive' } },
                  { guardianPhone: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        select: {
          id: true,
          fullName: true,
          studentCode: true,
          biometricEnrollId: true,
          guardianPhone: true,
          classId: true,
          schoolClass: { select: { id: true, name: true, section: true } },
        },
        orderBy: [{ fullName: 'asc' }],
      }),
      prisma.schoolClass.findMany({
        where: { tenantId, isActive: true },
        select: { id: true, name: true, section: true },
        orderBy: [{ name: 'asc' }, { section: 'asc' }],
      }),
    ]);

    if (students.length === 0) {
      return res.json({
        rows: [],
        summary: { total: 0, present: 0, absent: 0, late: 0 },
        pagination: { page: 1, limit, total: 0, totalPages: 1 },
        classes,
        filters: { startDate, endDate: effectiveEndDate },
      });
    }

    const studentIds = students.map((s) => s.id);
    const enrollIds = students
      .map((s) => s.biometricEnrollId?.trim())
      .filter((id): id is string => Boolean(id));
    const studentIdByEnroll = new Map<string, string>();
    for (const s of students) {
      const pin = s.biometricEnrollId?.trim();
      if (pin) studentIdByEnroll.set(pin, s.id);
    }

    const [rawPunches, manualRecords, devices] = await Promise.all([
      prisma.biometricRawPunch.findMany({
        where: {
          punchTime: { gte: rangeStartUtc, lte: rangeEndUtc },
          OR: [
            { studentId: { in: studentIds } },
            ...(enrollIds.length > 0 ? [{ enrollId: { in: enrollIds } }] : []),
          ],
        },
        select: {
          id: true,
          deviceSn: true,
          enrollId: true,
          studentId: true,
          punchTime: true,
        },
        orderBy: { punchTime: 'asc' },
      }),
      prisma.studentAttendanceRecord.findMany({
        where: {
          tenantId,
          studentId: { in: studentIds },
          date: { gte: dbDateStart, lte: dbDateEnd },
        },
      }),
      prisma.biometricDevice.findMany({
        select: { serialNumber: true, name: true },
      }),
    ]);

    const devNameMap = new Map(devices.map((d) => [d.serialNumber, d.name]));

    // Group raw biometric punches by studentId::YYYY-MM-DD (Baghdad)
    const punchesByKey = new Map<string, typeof rawPunches>();
    for (const p of rawPunches) {
      const matchedStudentId =
        p.studentId && studentIds.includes(p.studentId)
          ? p.studentId
          : studentIdByEnroll.get(p.enrollId.trim());
      if (!matchedStudentId) continue;
      const dKey = baghdadDateKey(p.punchTime);
      const mapKey = `${matchedStudentId}::${dKey}`;
      const list = punchesByKey.get(mapKey);
      if (list) list.push(p);
      else punchesByKey.set(mapKey, [p]);
    }

    // Group manual overrides by studentId::YYYY-MM-DD
    const manualByKey = new Map<string, (typeof manualRecords)[number]>();
    for (const m of manualRecords) {
      const dKey = baghdadDateKey(m.date);
      manualByKey.set(`${m.studentId}::${dKey}`, m);
    }

    const allRows: Array<{
      id: string;
      studentId: string;
      studentName: string;
      studentCode: string | null;
      biometricEnrollId: string | null;
      classId: string;
      className: string;
      classSection: string;
      date: string;
      checkIn: string | null;
      checkOut: string | null;
      punchCount: number;
      source: 'BIOMETRIC' | 'MANUAL';
      status: 'PRESENT' | 'LATE' | 'ABSENT';
      deviceName: string | null;
      notes: string | null;
      isManual: boolean;
    }> = [];

    let present = 0;
    let absent = 0;
    let late = 0;

    // Sort newest dates first
    const orderedDates = [...dateKeys].reverse();
    for (const dKey of orderedDates) {
      for (const s of students) {
        const mapKey = `${s.id}::${dKey}`;
        const deduped = dedupePunches60s(punchesByKey.get(mapKey) ?? []);
        const manual = manualByKey.get(mapKey);
        const firstPunch = deduped[0] ?? null;
        const lastPunch = deduped.length >= 2 ? deduped[deduped.length - 1] : null;
        const resolvedDeviceName = firstPunch
          ? devNameMap.get(firstPunch.deviceSn) ?? firstPunch.deviceSn
          : null;

        let checkIn: Date | null = null;
        let checkOut: Date | null = null;
        let status: 'PRESENT' | 'LATE' | 'ABSENT' = 'ABSENT';
        let source: 'BIOMETRIC' | 'MANUAL' = 'BIOMETRIC';
        let notes: string | null = null;
        let isManual = false;

        if (manual) {
          source = 'MANUAL';
          isManual = true;
          checkIn = manual.checkIn;
          checkOut = manual.checkOut;
          status = normalizeStatus(manual.status);
          notes = manual.notes ?? null;
        } else if (firstPunch) {
          source = 'BIOMETRIC';
          checkIn = firstPunch.punchTime;
          checkOut = lastPunch ? lastPunch.punchTime : null;
          const mins = baghdadWallMinutes(firstPunch.punchTime);
          status = mins > DEFAULT_LATE_CUTOFF_MINUTES ? 'LATE' : 'PRESENT';
        } else {
          source = 'BIOMETRIC';
          status = 'ABSENT';
        }

        if (status === 'PRESENT') present++;
        else if (status === 'LATE') late++;
        else absent++;

        allRows.push({
          id: `${s.id}_${dKey}`,
          studentId: s.id,
          studentName: s.fullName,
          studentCode: s.studentCode,
          biometricEnrollId: s.biometricEnrollId,
          classId: s.classId,
          className: s.schoolClass.name,
          classSection: s.schoolClass.section,
          date: dKey,
          checkIn: checkIn ? checkIn.toISOString() : null,
          checkOut: checkOut ? checkOut.toISOString() : null,
          punchCount: deduped.length,
          source,
          status,
          deviceName: resolvedDeviceName,
          notes,
          isManual,
        });
      }
    }

    const summary = {
      total: allRows.length,
      present,
      absent,
      late,
    };

    const filteredRows =
      statusFilter === 'ALL' || !['PRESENT', 'ABSENT', 'LATE'].includes(statusFilter)
        ? allRows
        : allRows.filter((r) => r.status === statusFilter);

    const total = filteredRows.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * limit;
    const paginatedRows = filteredRows.slice(startIdx, startIdx + limit);

    res.json({
      rows: paginatedRows,
      summary,
      pagination: {
        page: safePage,
        limit,
        total,
        totalPages,
      },
      classes,
      filters: { startDate, endDate: effectiveEndDate },
    });
  } catch (error) {
    console.error('GET /api/students/attendance error:', error);
    res.status(500).json({ error: 'Failed to load student attendance' });
  }
});

// ── POST /api/students/attendance/manual ─────────────────────────────────────
router.post('/manual', async (req: Request, res: Response) => {
  if (!canManageStudentAttendance(req)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  try {
    await ensureStudentsSchema();
    const tenantId = resolveTenantId(req);
    const { studentId, date, checkIn, checkOut, status, notes } = req.body || {};

    if (!studentId || !String(studentId).trim()) {
      return res.status(400).json({ error: 'هەڵبژاردنی خوێندکار پێویستە' });
    }
    const dateKey = typeof date === 'string' && DATE_RE.test(date.trim())
      ? date.trim()
      : baghdadDateKey(new Date());

    const student = await prisma.student.findFirst({
      where: { id: String(studentId).trim(), tenantId },
      select: { id: true, fullName: true },
    });
    if (!student) {
      return res.status(404).json({ error: 'خوێندکار نەدۆزرایەوە' });
    }

    const dbDate = baghdadDayStart(new Date(`${dateKey}T12:00:00+03:00`));
    const normalizedStatus = normalizeStatus(status);
    const parsedCheckIn = normalizedStatus === 'ABSENT' ? null : parseTimeOnBaghdadDate(checkIn, dateKey);
    const parsedCheckOut = normalizedStatus === 'ABSENT' ? null : parseTimeOnBaghdadDate(checkOut, dateKey);

    if (parsedCheckIn && parsedCheckOut && parsedCheckOut.getTime() < parsedCheckIn.getTime()) {
      return res.status(400).json({ error: 'کاتی دەرچوون ناتوانێت پێش کاتی هاتن بێت' });
    }

    const record = await prisma.studentAttendanceRecord.upsert({
      where: {
        studentId_date: {
          studentId: student.id,
          date: dbDate,
        },
      },
      update: {
        checkIn: parsedCheckIn,
        checkOut: parsedCheckOut,
        status: normalizedStatus,
        notes: notes !== undefined ? (notes ? String(notes).trim() : null) : undefined,
        recordedByUserId: req.user?.id ?? null,
      },
      create: {
        tenantId,
        studentId: student.id,
        date: dbDate,
        checkIn: parsedCheckIn,
        checkOut: parsedCheckOut,
        status: normalizedStatus,
        notes: notes ? String(notes).trim() : null,
        recordedByUserId: req.user?.id ?? null,
      },
    });

    res.status(200).json({
      ...record,
      date: dateKey,
      studentName: student.fullName,
    });
  } catch (error) {
    console.error('POST /api/students/attendance/manual error:', error);
    res.status(500).json({ error: 'Failed to save manual student attendance' });
  }
});

export default router;
