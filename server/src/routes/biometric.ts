import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requireAdmin } from '../middleware/rbac.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';
import {
  buildUserSyncCommands,
  checkGlobalEnrollIdAvailable,
  cleanAdmsField,
  getNextEnrollId,
  upsertUsbTemplateAndSync,
} from '../lib/biometricSync.js';

const router = Router();

router.use(requireAdmin);

// ── GET /api/biometric/devices ───────────────────────────────────────────────
router.get('/devices', async (_req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const [devices, cmdTotals, cmdPending, punchCounts, bioRows] = await Promise.all([
      prisma.biometricDevice.findMany({
        orderBy: [{ lastSeenAt: 'desc' }, { createdAt: 'desc' }],
      }),
      prisma.deviceCommand.groupBy({
        by: ['deviceSn'],
        _count: { _all: true },
      }),
      prisma.deviceCommand.groupBy({
        by: ['deviceSn'],
        where: { status: 'PENDING' },
        _count: { _all: true },
      }),
      prisma.biometricRawPunch.groupBy({
        by: ['deviceSn'],
        _count: { _all: true },
      }),
      prisma.employeeBiometric.findMany({
        where: { sourceDeviceSn: { not: null } },
        select: {
          sourceDeviceSn: true,
          fingerprintCount: true,
          hasFingerprint: true,
          hasFace: true,
          hasPalm: true,
          palmCount: true,
        },
      }),
    ]);

    const totalCmdMap = new Map(cmdTotals.map((r) => [r.deviceSn, r._count._all]));
    const pendingCmdMap = new Map(cmdPending.map((r) => [r.deviceSn, r._count._all]));
    const punchMap = new Map(punchCounts.map((r) => [r.deviceSn, r._count._all]));
    const bioStatsMap = new Map<string, { fp: number; face: number; palm: number }>();

    for (const b of bioRows) {
      if (!b.sourceDeviceSn) continue;
      const cur = bioStatsMap.get(b.sourceDeviceSn) ?? { fp: 0, face: 0, palm: 0 };
      if (b.hasFingerprint) cur.fp += b.fingerprintCount || 1;
      if (b.hasFace) cur.face += 1;
      if (b.hasPalm) cur.palm += b.palmCount || 1;
      bioStatsMap.set(b.sourceDeviceSn, cur);
    }

    res.json(
      devices.map((d) => {
        const bio = bioStatsMap.get(d.serialNumber) ?? { fp: 0, face: 0, palm: 0 };
        const dbTx = punchMap.get(d.serialNumber) ?? 0;
        return {
          ...d,
          lastIp: d.ipAddress,
          area: d.area || d.location || null,
          fpQty: Math.max(d.fpQty, bio.fp),
          faceQty: Math.max(d.faceQty, bio.face),
          palmQty: Math.max(d.palmQty, bio.palm),
          transactionQty: Math.max(d.transactionQty, dbTx),
          pendingCmdQty: pendingCmdMap.get(d.serialNumber) ?? 0,
          totalCmdQty: totalCmdMap.get(d.serialNumber) ?? 0,
        };
      }),
    );
  } catch (error) {
    console.error('GET /api/biometric/devices error:', error);
    res.status(500).json({ error: 'Failed to fetch biometric devices' });
  }
});

// ── POST /api/biometric/devices — Manually add a device ──────────────────────
router.post('/devices', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const {
      serialNumber,
      name,
      area,
      location,
      ipAddress,
      timezone,
      isActive,
      isEnrollmentStation,
      autoSyncBiometrics,
    } = req.body as {
      serialNumber?: string;
      name?: string;
      area?: string | null;
      location?: string | null;
      ipAddress?: string | null;
      timezone?: number | string;
      isActive?: boolean;
      isEnrollmentStation?: boolean;
      autoSyncBiometrics?: boolean;
    };

    const sn = String(serialNumber ?? '').trim();
    const devName = String(name ?? '').trim();
    if (!sn || !devName) {
      return res.status(400).json({ error: 'ژمارەی زنجیرەیی (SN) و ناوی ئامێر پێویستن' });
    }

    const exists = await prisma.biometricDevice.findUnique({ where: { serialNumber: sn } });
    if (exists) {
      return res.status(409).json({ error: 'ئامێرێک بەم SNـە پێشتر تۆمارکراوە' });
    }

    const areaVal = (area ?? location) ? String(area ?? location).trim() || null : null;
    const tzNum = Number.parseInt(String(timezone ?? 3), 10);
    const created = await prisma.biometricDevice.create({
      data: {
        serialNumber: sn,
        name: devName,
        area: areaVal,
        location: areaVal,
        ipAddress: ipAddress ? String(ipAddress).trim() || null : null,
        timezone: Number.isFinite(tzNum) && tzNum >= -12 && tzNum <= 14 ? tzNum : 3,
        isActive: isActive !== false,
        isEnrollmentStation: isEnrollmentStation === true,
        autoSyncBiometrics: autoSyncBiometrics !== false,
      },
    });
    res.status(201).json({
      ...created,
      lastIp: created.ipAddress,
      area: created.area || created.location || null,
      pendingCmdQty: 0,
      totalCmdQty: 0,
    });
  } catch (error) {
    console.error('POST /api/biometric/devices error:', error);
    res.status(500).json({ error: 'Failed to add biometric device' });
  }
});

// ── PATCH /api/biometric/devices/:id ─────────────────────────────────────────
router.patch('/devices/:id', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const id = String(req.params.id);
    const {
      name,
      location,
      area,
      ipAddress,
      timezone,
      isActive,
      isEnrollmentStation,
      autoSyncBiometrics,
    } = req.body as {
      name?: string;
      location?: string | null;
      area?: string | null;
      ipAddress?: string | null;
      timezone?: number | string;
      isActive?: boolean;
      isEnrollmentStation?: boolean;
      autoSyncBiometrics?: boolean;
    };

    const existing = await prisma.biometricDevice.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Biometric device not found' });
    }

    const updateData: any = {};
    if (name !== undefined) {
      const trimmed = String(name).trim();
      if (!trimmed) {
        return res.status(400).json({ error: 'Device name cannot be empty' });
      }
      updateData.name = trimmed;
    }
    if (area !== undefined || location !== undefined) {
      const rawArea = area !== undefined ? area : location;
      const val = rawArea === null || String(rawArea).trim() === '' ? null : String(rawArea).trim();
      updateData.area = val;
      updateData.location = val;
    }
    if (ipAddress !== undefined) {
      updateData.ipAddress = ipAddress === null || String(ipAddress).trim() === ''
        ? null
        : String(ipAddress).trim();
    }
    if (timezone !== undefined) {
      const tzNum = Number.parseInt(String(timezone), 10);
      if (Number.isFinite(tzNum) && tzNum >= -12 && tzNum <= 14) {
        updateData.timezone = tzNum;
      }
    }
    if (isActive !== undefined) {
      updateData.isActive = Boolean(isActive);
    }
    if (isEnrollmentStation !== undefined) {
      updateData.isEnrollmentStation = Boolean(isEnrollmentStation);
    }
    if (autoSyncBiometrics !== undefined) {
      updateData.autoSyncBiometrics = Boolean(autoSyncBiometrics);
    }

    const updated = await prisma.biometricDevice.update({
      where: { id },
      data: updateData,
    });
    res.json({ ...updated, lastIp: updated.ipAddress, area: updated.area || updated.location || null });
  } catch (error) {
    console.error('PATCH /api/biometric/devices/:id error:', error);
    res.status(500).json({ error: 'Failed to update biometric device' });
  }
});

// ── DELETE /api/biometric/devices/:id ────────────────────────────────────────
router.delete('/devices/:id', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const id = String(req.params.id);
    const existing = await prisma.biometricDevice.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Biometric device not found' });
    }
    await prisma.$transaction([
      prisma.deviceCommand.deleteMany({ where: { deviceSn: existing.serialNumber } }),
      prisma.biometricDevice.delete({ where: { id } }),
    ]);
    res.json({ ok: true, serialNumber: existing.serialNumber });
  } catch (error) {
    console.error('DELETE /api/biometric/devices/:id error:', error);
    res.status(500).json({ error: 'Failed to delete biometric device' });
  }
});

// ── GET /api/biometric/punches & /logs ───────────────────────────────────────
async function handleGetPunches(req: Request, res: Response) {
  try {
    await ensureAttendanceSettingColumns();
    const deviceSn = typeof req.query.deviceSn === 'string' ? req.query.deviceSn.trim() : '';
    const processedParam = typeof req.query.processed === 'string' ? req.query.processed.trim().toLowerCase() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const fromParam = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const toParam = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const limitRaw = Number.parseInt(String(req.query.limit ?? '200'), 10);
    const take = Number.isFinite(limitRaw) ? Math.max(1, Math.min(500, limitRaw)) : 200;

    const where: any = {};
    if (deviceSn) where.deviceSn = deviceSn;
    if (processedParam === 'true') where.processed = true;
    else if (processedParam === 'false') where.processed = false;

    if (fromParam || toParam) {
      const punchTime: any = {};
      if (/^\d{4}-\d{2}-\d{2}$/.test(fromParam)) {
        punchTime.gte = new Date(`${fromParam}T00:00:00+03:00`);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(toParam)) {
        punchTime.lte = new Date(`${toParam}T23:59:59.999+03:00`);
      }
      if (Object.keys(punchTime).length > 0) {
        where.punchTime = punchTime;
      }
    }

    if (search) {
      const matchedEmployees = await prisma.employee.findMany({
        where: {
          OR: [
            { firstName: { contains: search, mode: 'insensitive' } },
            { lastName: { contains: search, mode: 'insensitive' } },
            { employeeId: { contains: search, mode: 'insensitive' } },
            { biometricEnrollId: { contains: search, mode: 'insensitive' } },
          ],
        },
        select: { id: true },
      });
      const matchedEmpIds = matchedEmployees.map((e) => e.id);
      where.OR = [
        { enrollId: { contains: search, mode: 'insensitive' } },
        ...(matchedEmpIds.length > 0 ? [{ employeeId: { in: matchedEmpIds } }] : []),
      ];
    }

    const [punches, devices] = await Promise.all([
      prisma.biometricRawPunch.findMany({
        where,
        orderBy: [{ punchTime: 'desc' }, { createdAt: 'desc' }],
        take,
      }),
      prisma.biometricDevice.findMany({ select: { serialNumber: true, name: true } }),
    ]);
    const devNameMap = new Map(devices.map((d) => [d.serialNumber, d.name]));

    const empIds = Array.from(
      new Set(punches.map(p => p.employeeId).filter((id): id is string => Boolean(id))),
    );
    const enrollIds = Array.from(
      new Set(punches.map(p => p.enrollId.trim()).filter(Boolean)),
    );
    const [employees, bioPhotos] = await Promise.all([
      empIds.length > 0
        ? prisma.employee.findMany({
            where: { id: { in: empIds } },
            select: {
              id: true,
              employeeId: true,
              firstName: true,
              lastName: true,
              avatar: true,
              biometricEnrollId: true,
              department: { select: { id: true, name: true } },
            },
          })
        : Promise.resolve([]),
      enrollIds.length > 0
        ? prisma.employeeBiometric.findMany({
            where: { enrollId: { in: enrollIds }, userPicBase64: { not: null } },
            select: { enrollId: true, userPicBase64: true },
          })
        : Promise.resolve([]),
    ]);
    const empMap = new Map(employees.map(e => [e.id, e]));
    const bioPhotoMap = new Map(
      bioPhotos
        .filter(b => b.userPicBase64 && b.userPicBase64.trim().length > 0)
        .map(b => [b.enrollId.trim(), b.userPicBase64!.trim()]),
    );

    const enriched = punches.map(p => ({
      ...p,
      deviceName: devNameMap.get(p.deviceSn) ?? null,
      bioPhotoBase64: bioPhotoMap.get(p.enrollId.trim()) ?? null,
      employee: p.employeeId ? empMap.get(p.employeeId) ?? null : null,
    }));

    res.json(enriched);
  } catch (error) {
    console.error('GET /api/biometric/punches error:', error);
    res.status(500).json({ error: 'Failed to fetch biometric punches' });
  }
}

router.get('/punches', handleGetPunches);
router.get('/logs', handleGetPunches);

// ── Helpers for ADMS multi-device commands ───────────────────────────────────
function fmtBaghdadAdmsDateTime(date: Date): string {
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
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const hh = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')} ${hh}:${get('minute')}:${get('second')}`;
}

// ── GET /api/biometric/commands ──────────────────────────────────────────────
router.get('/commands', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const deviceSn = typeof req.query.deviceSn === 'string' ? req.query.deviceSn.trim() : '';
    const statusParam = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';

    const where: any = {};
    if (deviceSn) where.deviceSn = deviceSn;
    if (['PENDING', 'SENT', 'ACK_OK', 'ACK_ERROR'].includes(statusParam)) {
      where.status = statusParam;
    }

    const [commands, devices] = await Promise.all([
      prisma.deviceCommand.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { seq: 'desc' }],
        take: 100,
      }),
      prisma.biometricDevice.findMany({ select: { serialNumber: true, name: true } }),
    ]);
    const devNameMap = new Map(devices.map((d) => [d.serialNumber, d.name]));

    res.json(
      commands.map((c) => ({
        ...c,
        deviceName: devNameMap.get(c.deviceSn) ?? null,
      })),
    );
  } catch (error) {
    console.error('GET /api/biometric/commands error:', error);
    res.status(500).json({ error: 'Failed to fetch device commands' });
  }
});

// ── POST /api/biometric/commands/clear-pending ──────────────────────────────
router.post('/commands/clear-pending', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const { deviceSns } = (req.body || {}) as { deviceSns?: string[] };
    const where: any = { status: 'PENDING' };
    if (Array.isArray(deviceSns) && deviceSns.length > 0) {
      where.deviceSn = { in: deviceSns.map((s) => String(s).trim()).filter(Boolean) };
    }
    const result = await prisma.deviceCommand.deleteMany({ where });
    res.json({ deletedCount: result.count });
  } catch (error) {
    console.error('POST /api/biometric/commands/clear-pending error:', error);
    res.status(500).json({ error: 'Failed to clear pending commands' });
  }
});

// ── GET /api/biometric/employee-biometrics ───────────────────────────────────
router.get('/employee-biometrics', async (_req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const [bioRows, mappedEmployees, devices] = await Promise.all([
      prisma.employeeBiometric.findMany({
        orderBy: [{ updatedAt: 'desc' }],
        select: {
          id: true,
          enrollId: true,
          employeeId: true,
          name: true,
          privilege: true,
          cardNo: true,
          hasFingerprint: true,
          fingerprintCount: true,
          fpVersion: true,
          hasFace: true,
          faceMajorVer: true,
          faceMinorVer: true,
          faceFormat: true,
          hasPalm: true,
          palmCount: true,
          hasVlFace: true,
          vlFaceVersion: true,
          userPicBase64: true,
          userPicSize: true,
          userPicRegisteredAt: true,
          sourceDeviceSn: true,
          updatedAt: true,
        },
      }),
      prisma.employee.findMany({
        where: { isActive: true, biometricEnrollId: { not: null } },
        select: {
          id: true,
          employeeId: true,
          firstName: true,
          lastName: true,
          avatar: true,
          biometricEnrollId: true,
          department: { select: { id: true, name: true } },
        },
      }),
      prisma.biometricDevice.findMany({ select: { serialNumber: true, name: true } }),
    ]);

    const devNameMap = new Map(devices.map((d) => [d.serialNumber, d.name]));
    const empById = new Map(mappedEmployees.map((e) => [e.id, e]));
    const empByEnroll = new Map(
      mappedEmployees
        .filter((e) => e.biometricEnrollId)
        .map((e) => [e.biometricEnrollId!.trim(), e]),
    );
    const seenEnroll = new Set<string>();

    const rows = bioRows.map(({ userPicBase64, ...r }) => {
      seenEnroll.add(r.enrollId);
      const emp = (r.employeeId ? empById.get(r.employeeId) : undefined) ?? empByEnroll.get(r.enrollId) ?? null;
      const trimmedPic = userPicBase64?.trim() || null;
      const hasBioPhoto = Boolean(trimmedPic);
      const faceVersion = r.faceMajorVer
        ? `${r.faceMajorVer}${r.faceMinorVer ? `.${r.faceMinorVer}` : ''}`
        : null;
      const effectiveHasFace = r.hasFace || r.hasVlFace || hasBioPhoto;
      const effectiveHasVlFace = r.hasVlFace || hasBioPhoto;
      return {
        ...r,
        hasFace: effectiveHasFace,
        faceVersion,
        hasVlFace: effectiveHasVlFace,
        vlFaceVersion: r.vlFaceVersion || null,
        hasBioPhoto,
        bioPhotoBase64: trimmedPic,
        deviceName: r.sourceDeviceSn ? devNameMap.get(r.sourceDeviceSn) ?? null : null,
        hasUserPic: (r.userPicSize != null && r.userPicSize > 0) || hasBioPhoto,
        employee: emp,
      };
    });

    // Include mapped active employees that don't yet have biometric templates pulled from devices
    for (const emp of mappedEmployees) {
      const pin = emp.biometricEnrollId?.trim();
      if (!pin || seenEnroll.has(pin)) continue;
      rows.push({
        id: `emp-${emp.id}`,
        enrollId: pin,
        employeeId: emp.id,
        name: `${emp.firstName} ${emp.lastName}`,
        privilege: 0,
        cardNo: null,
        hasFingerprint: false,
        fingerprintCount: 0,
        fpVersion: null,
        hasFace: false,
        faceVersion: null,
        faceMajorVer: null,
        faceMinorVer: null,
        faceFormat: null,
        hasPalm: false,
        palmCount: 0,
        hasVlFace: false,
        vlFaceVersion: null,
        hasBioPhoto: false,
        userPicSize: null,
        userPicRegisteredAt: null,
        sourceDeviceSn: null,
        deviceName: null,
        updatedAt: new Date(0),
        bioPhotoBase64: null,
        hasUserPic: false,
        employee: emp,
      });
    }

    res.json(rows);
  } catch (error) {
    console.error('GET /api/biometric/employee-biometrics error:', error);
    res.status(500).json({ error: 'Failed to fetch employee biometrics' });
  }
});

// ── GET /api/biometric/bio-photos — Side-by-side User vs Bio-Photo ──────────
router.get('/bio-photos', async (_req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const [bioRows, devices, mappedEmployees] = await Promise.all([
      prisma.employeeBiometric.findMany({
        where: {
          OR: [
            { userPicBase64: { not: null } },
            { hasFace: true },
          ],
        },
        orderBy: [{ userPicRegisteredAt: 'desc' }, { updatedAt: 'desc' }],
        select: {
          id: true,
          enrollId: true,
          employeeId: true,
          name: true,
          userPicBase64: true,
          userPicSize: true,
          userPicRegisteredAt: true,
          sourceDeviceSn: true,
          updatedAt: true,
        },
      }),
      prisma.biometricDevice.findMany({
        select: { serialNumber: true, area: true, location: true, name: true },
      }),
      prisma.employee.findMany({
        where: { biometricEnrollId: { not: null } },
        select: {
          id: true,
          employeeId: true,
          firstName: true,
          lastName: true,
          avatar: true,
          biometricEnrollId: true,
          department: { select: { id: true, name: true } },
        },
      }),
    ]);

    const devMap = new Map(devices.map((d) => [d.serialNumber, d]));
    const empById = new Map(mappedEmployees.map((e) => [e.id, e]));
    const empByEnroll = new Map(
      mappedEmployees
        .filter((e) => e.biometricEnrollId)
        .map((e) => [e.biometricEnrollId!.trim(), e]),
    );

    const toDataUrl = (raw: string | null): string | null => {
      if (!raw) return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;
      if (trimmed.startsWith('data:image/')) return trimmed;
      return `data:image/jpeg;base64,${trimmed}`;
    };

    const result = bioRows.map((b) => {
      const emp = (b.employeeId ? empById.get(b.employeeId) : undefined) ?? empByEnroll.get(b.enrollId) ?? null;
      const dev = b.sourceDeviceSn ? devMap.get(b.sourceDeviceSn) : undefined;
      return {
        id: b.id,
        enrollId: b.enrollId,
        employeeCode: emp?.employeeId ?? null,
        employeeName: emp ? `${emp.firstName} ${emp.lastName}` : (b.name || '—'),
        departmentName: emp?.department?.name ?? null,
        userPhotoUrl: emp?.avatar ?? null,
        bioPhotoDataUrl: toDataUrl(b.userPicBase64),
        serialNumber: b.sourceDeviceSn ?? null,
        deviceName: dev?.name ?? null,
        area: dev?.area || dev?.location || null,
        registeredAt: b.userPicRegisteredAt ?? b.updatedAt,
      };
    });

    res.json(result);
  } catch (error) {
    console.error('GET /api/biometric/bio-photos error:', error);
    res.status(500).json({ error: 'Failed to fetch bio photos' });
  }
});

// ── POST /api/biometric/sync-users — Bulk push users + biometrics ────────────
router.post('/sync-users', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const {
      deviceSns,
      employeeIds,
      studentIds,
      enrollIds,
      includeBiometrics = true,
    } = req.body as {
      deviceSns?: string[];
      employeeIds?: string[];
      studentIds?: string[];
      enrollIds?: string[];
      includeBiometrics?: boolean;
    };

    const targetSns = Array.isArray(deviceSns)
      ? Array.from(new Set(deviceSns.map((s) => String(s).trim()).filter(Boolean)))
      : [];
    if (targetSns.length === 0) {
      return res.status(400).json({ error: 'تکایە لانیکەم یەک ئامێر هەڵبژێرە' });
    }

    const devices = await prisma.biometricDevice.findMany({
      where: { serialNumber: { in: targetSns } },
      select: { serialNumber: true },
    });
    const validSns = devices.map((d) => d.serialNumber);
    if (validSns.length === 0) {
      return res.status(404).json({ error: 'هیچ ئامێرێکی تۆمارکراو نەدۆزرایەوە' });
    }

    // Strict global unique enrollId guard across BOTH active Employees and active Students
    const [allMappedEmployees, allMappedStudents] = await Promise.all([
      prisma.employee.findMany({
        where: { isActive: true, biometricEnrollId: { not: null } },
        select: {
          id: true,
          employeeId: true,
          firstName: true,
          lastName: true,
          biometricEnrollId: true,
        },
      }),
      prisma.student.findMany({
        where: { status: 'ACTIVE', biometricEnrollId: { not: null } },
        select: {
          id: true,
          studentCode: true,
          fullName: true,
          biometricEnrollId: true,
        },
      }),
    ]);

    const byNormalizedPin = new Map<
      string,
      Array<{ kind: 'EMPLOYEE' | 'STUDENT'; id: string; code: string | null; name: string }>
    >();
    for (const e of allMappedEmployees) {
      const norm = e.biometricEnrollId?.trim().toLowerCase();
      if (!norm) continue;
      const list = byNormalizedPin.get(norm) ?? [];
      list.push({
        kind: 'EMPLOYEE',
        id: e.id,
        code: e.employeeId,
        name: `${e.firstName} ${e.lastName}`,
      });
      byNormalizedPin.set(norm, list);
    }
    for (const s of allMappedStudents) {
      const norm = s.biometricEnrollId?.trim().toLowerCase();
      if (!norm) continue;
      const list = byNormalizedPin.get(norm) ?? [];
      list.push({
        kind: 'STUDENT',
        id: s.id,
        code: s.studentCode,
        name: s.fullName,
      });
      byNormalizedPin.set(norm, list);
    }

    const duplicates = Array.from(byNormalizedPin.entries())
      .filter(([, list]) => list.length > 1)
      .map(([enrollId, owners]) => ({ enrollId, owners }));
    if (duplicates.length > 0) {
      return res.status(409).json({
        error: 'ئەم Enroll IDـانە لەسەر زیاتر لە یەک کارمەند/خوێندکار دووبارە بوونەتەوە. تکایە پێش هاوکاتکردن یەکتریان بکە.',
        code: 'DUPLICATE_ENROLL_ID',
        conflicts: duplicates,
      });
    }

    const hasEmpFilter = Array.isArray(employeeIds) && employeeIds.length > 0;
    const hasStudFilter = Array.isArray(studentIds) && studentIds.length > 0;
    const hasEnrollFilter = Array.isArray(enrollIds) && enrollIds.length > 0;
    const cleanEnrollFilter = hasEnrollFilter
      ? enrollIds!.map((id) => String(id).trim()).filter(Boolean)
      : [];

    const empIdSet = hasEmpFilter ? new Set(employeeIds!.map(String)) : null;
    const studIdSet = hasStudFilter ? new Set(studentIds!.map(String)) : null;
    const enrollSet = hasEnrollFilter ? new Set(cleanEnrollFilter) : null;

    // If caller explicitly passed only employeeIds (without studentIds), sync only employees;
    // otherwise sync ALL matching active Employees AND active Students regardless of sourceDeviceSn.
    const employees = hasStudFilter && !hasEmpFilter
      ? []
      : allMappedEmployees.filter((e) => {
          const pin = e.biometricEnrollId?.trim();
          if (!pin) return false;
          if (empIdSet && !empIdSet.has(e.id)) return false;
          if (enrollSet && !enrollSet.has(pin)) return false;
          return true;
        });

    const students = hasEmpFilter && !hasStudFilter
      ? []
      : allMappedStudents.filter((s) => {
          const pin = s.biometricEnrollId?.trim();
          if (!pin) return false;
          if (studIdSet && !studIdSet.has(s.id)) return false;
          if (enrollSet && !enrollSet.has(pin)) return false;
          return true;
        });

    const targetEnrollIds = [
      ...employees.map((e) => e.biometricEnrollId!.trim()),
      ...students.map((s) => s.biometricEnrollId!.trim()),
    ];
    const targetEmployeeIds = employees.map((e) => e.id);
    const targetStudentIds = students.map((s) => s.id);

    const bioRows = (targetEnrollIds.length > 0 || targetEmployeeIds.length > 0 || targetStudentIds.length > 0)
      ? await prisma.employeeBiometric.findMany({
          where: {
            OR: [
              ...(targetEnrollIds.length > 0 ? [{ enrollId: { in: targetEnrollIds } }] : []),
              ...(targetEmployeeIds.length > 0 ? [{ employeeId: { in: targetEmployeeIds } }] : []),
              ...(targetStudentIds.length > 0 ? [{ studentId: { in: targetStudentIds } }] : []),
            ],
          },
        })
      : [];
    const bioMap = new Map(bioRows.map((b) => [b.enrollId, b]));
    const bioByEmpId = new Map<string, (typeof bioRows)[number]>();
    const bioByStudId = new Map<string, (typeof bioRows)[number]>();
    for (const b of bioRows) {
      if (b.employeeId) bioByEmpId.set(b.employeeId, b);
      if (b.studentId) bioByStudId.set(b.studentId, b);
    }

    // Conflict guards for Employees
    for (const emp of employees) {
      const pin = emp.biometricEnrollId!.trim();
      const byPin = bioMap.get(pin);
      if (byPin && ((byPin.employeeId && byPin.employeeId !== emp.id) || byPin.studentId)) {
        return res.status(409).json({
          error: `تێمپڵەیتی بایۆمەتری بۆ Enroll ID=${pin} بە کەسێکی ترەوە بەستراوە.`,
          code: 'ENROLL_ID_CONFLICT',
          enrollId: pin,
          employeeId: emp.id,
        });
      }
      const byEmp = bioByEmpId.get(emp.id);
      if (byEmp && byEmp.enrollId !== pin) {
        return res.status(409).json({
          error: `کارمەند ${emp.firstName} ${emp.lastName} پێشتر تێمپڵەیتی هەیە لە ژێر Enroll ID=${byEmp.enrollId} (جیاوازە لە ${pin}).`,
          code: 'ENROLL_ID_CONFLICT',
          enrollId: pin,
          existingEnrollId: byEmp.enrollId,
          employeeId: emp.id,
        });
      }
    }

    // Conflict guards for Students
    for (const stud of students) {
      const pin = stud.biometricEnrollId!.trim();
      const byPin = bioMap.get(pin);
      if (byPin && ((byPin.studentId && byPin.studentId !== stud.id) || byPin.employeeId)) {
        return res.status(409).json({
          error: `تێمپڵەیتی بایۆمەتری بۆ Enroll ID=${pin} بە کەسێکی ترەوە بەستراوە.`,
          code: 'ENROLL_ID_CONFLICT',
          enrollId: pin,
          studentId: stud.id,
        });
      }
      const byStud = bioByStudId.get(stud.id);
      if (byStud && byStud.enrollId !== pin) {
        return res.status(409).json({
          error: `خوێندکار ${stud.fullName} پێشتر تێمپڵەیتی هەیە لە ژێر Enroll ID=${byStud.enrollId} (جیاوازە لە ${pin}).`,
          code: 'ENROLL_ID_CONFLICT',
          enrollId: pin,
          existingEnrollId: byStud.enrollId,
          studentId: stud.id,
        });
      }
    }

    const toCreate: Array<{
      deviceSn: string;
      commandType: string;
      commandText: string;
      createdByUserId: string | null;
    }> = [];

    for (const emp of employees) {
      const pin = emp.biometricEnrollId!.trim();
      const bio = bioMap.get(pin) ?? bioByEmpId.get(emp.id);
      const displayName = cleanAdmsField(bio?.name || `${emp.firstName} ${emp.lastName}`);
      toCreate.push(
        ...buildUserSyncCommands({
          deviceSns: validSns,
          pin,
          displayName,
          privilege: bio?.privilege ?? 0,
          cardNo: bio?.cardNo,
          bio,
          includeBiometrics,
          createdByUserId: req.user?.id ?? null,
        }),
      );
    }

    for (const stud of students) {
      const pin = stud.biometricEnrollId!.trim();
      const bio = bioMap.get(pin) ?? bioByStudId.get(stud.id);
      const displayName = cleanAdmsField(bio?.name || stud.fullName);
      toCreate.push(
        ...buildUserSyncCommands({
          deviceSns: validSns,
          pin,
          displayName,
          privilege: bio?.privilege ?? 0,
          cardNo: bio?.cardNo,
          bio,
          includeBiometrics,
          createdByUserId: req.user?.id ?? null,
        }),
      );
    }

    if (toCreate.length === 0) {
      return res.json({
        queuedCount: 0,
        deviceCount: validSns.length,
        userCount: 0,
        employeeCount: 0,
        studentCount: 0,
      });
    }

    const result = await prisma.deviceCommand.createMany({ data: toCreate });
    res.status(201).json({
      queuedCount: result.count,
      deviceCount: validSns.length,
      userCount: employees.length + students.length,
      employeeCount: employees.length,
      studentCount: students.length,
    });
  } catch (error) {
    console.error('POST /api/biometric/sync-users error:', error);
    res.status(500).json({ error: 'Failed to queue sync commands' });
  }
});

// ── POST /api/biometric/delete-user — Delete user from devices ───────────────
router.post('/delete-user', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const { enrollId, deviceSns } = req.body as { enrollId?: string; deviceSns?: string[] };
    const pin = String(enrollId ?? '').trim();
    if (!pin) {
      return res.status(400).json({ error: 'تکایە Enroll ID دیاری بکە' });
    }

    const where: any = {};
    if (Array.isArray(deviceSns) && deviceSns.length > 0) {
      where.serialNumber = { in: deviceSns.map((s) => String(s).trim()).filter(Boolean) };
    }
    const devices = await prisma.biometricDevice.findMany({
      where,
      select: { serialNumber: true },
    });
    if (devices.length === 0) {
      return res.status(404).json({ error: 'هیچ ئامێرێک نەدۆزرایەوە' });
    }

    const result = await prisma.deviceCommand.createMany({
      data: devices.map((d) => ({
        deviceSn: d.serialNumber,
        commandType: 'DATA_DELETE_USER',
        commandText: `DATA DELETE USERINFO PIN=${pin}`,
        createdByUserId: req.user?.id ?? null,
      })),
    });

    res.status(201).json({
      queuedCount: result.count,
      deviceCount: devices.length,
      enrollId: pin,
    });
  } catch (error) {
    console.error('POST /api/biometric/delete-user error:', error);
    res.status(500).json({ error: 'Failed to queue delete user commands' });
  }
});

// ── POST /api/biometric/devices/command — Control commands ───────────────────
router.post('/devices/command', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const { deviceSns, action, confirmClearData } = req.body as {
      deviceSns?: string[];
      action?: string;
      confirmClearData?: boolean;
    };

    const normalizedAction = String(action ?? '').trim().toUpperCase();
    const allowedActions = [
      'SYNC_TIME',
      'REBOOT',
      'CLEAR_LOG',
      'CLEAR_DATA',
      'INFO',
      'DATA_QUERY',
      'UPLOAD_TRANSACTION',
    ];
    if (!allowedActions.includes(normalizedAction)) {
      return res.status(400).json({ error: 'فەرمانی نادروستە' });
    }

    // Strict safety guard: block CLEAR_DATA without explicit confirmation flag
    if (normalizedAction === 'CLEAR_DATA' && confirmClearData !== true) {
      return res.status(400).json({
        error: 'بۆ سڕینەوەی هەموو داتای ئامێر دڵنیاکردنەوەی ئاشکرا پێویستە.',
        code: 'CONFIRMATION_REQUIRED',
      });
    }

    const targetSns = Array.isArray(deviceSns)
      ? Array.from(new Set(deviceSns.map((s) => String(s).trim()).filter(Boolean)))
      : [];
    if (targetSns.length === 0) {
      return res.status(400).json({ error: 'تکایە لانیکەم یەک ئامێر هەڵبژێرە' });
    }

    const devices = await prisma.biometricDevice.findMany({
      where: { serialNumber: { in: targetSns } },
      select: { serialNumber: true },
    });
    if (devices.length === 0) {
      return res.status(404).json({ error: 'هیچ ئامێرێکی تۆمارکراو نەدۆزرایەوە' });
    }

    const commandItems: Array<{ commandType: string; commandText: string }> = [];
    switch (normalizedAction) {
      case 'SYNC_TIME':
        commandItems.push({
          commandType: 'SYNC_TIME',
          commandText: `SET OPTIONS DateTime=${fmtBaghdadAdmsDateTime(new Date())}`,
        });
        break;
      case 'REBOOT':
        commandItems.push({ commandType: 'REBOOT', commandText: 'REBOOT' });
        break;
      case 'CLEAR_LOG':
        commandItems.push({ commandType: 'CLEAR_LOG', commandText: 'CLEAR LOG' });
        break;
      case 'CLEAR_DATA':
        commandItems.push({ commandType: 'CLEAR_DATA', commandText: 'CLEAR DATA' });
        break;
      case 'INFO':
        commandItems.push({ commandType: 'INFO', commandText: 'INFO' });
        break;
      case 'DATA_QUERY':
        commandItems.push(
          { commandType: 'DATA_QUERY_ATTLOG', commandText: 'DATA QUERY ATTLOG' },
          { commandType: 'DATA_QUERY_USERINFO', commandText: 'DATA QUERY USERINFO' },
          { commandType: 'DATA_QUERY_BIODATA', commandText: 'DATA QUERY BIODATA Type=9' },
          { commandType: 'DATA_QUERY_USERPIC', commandText: 'DATA QUERY USERPIC' },
        );
        break;
      case 'UPLOAD_TRANSACTION':
        commandItems.push({ commandType: 'UPLOAD_TRANSACTION', commandText: 'CHECK' });
        break;
    }

    const toCreate = devices.flatMap((d) =>
      commandItems.map((cmd) => ({
        deviceSn: d.serialNumber,
        commandType: cmd.commandType,
        commandText: cmd.commandText,
        createdByUserId: req.user?.id ?? null,
      })),
    );

    const result = await prisma.deviceCommand.createMany({ data: toCreate });

    res.status(201).json({
      queuedCount: result.count,
      deviceCount: devices.length,
      action: normalizedAction,
      commandText: commandItems.map((c) => c.commandText).join(' | '),
    });
  } catch (error) {
    console.error('POST /api/biometric/devices/command error:', error);
    res.status(500).json({ error: 'Failed to queue device command' });
  }
});

// ── GET /api/biometric/commands/:id — Poll single command status ────────────
router.get('/commands/:id', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const id = String(req.params.id);
    const cmd = await prisma.deviceCommand.findUnique({ where: { id } });
    if (!cmd) return res.status(404).json({ error: 'Command not found' });
    const dev = await prisma.biometricDevice.findUnique({
      where: { serialNumber: cmd.deviceSn },
      select: { name: true },
    });
    res.json({ ...cmd, deviceName: dev?.name ?? null });
  } catch (error) {
    console.error('GET /api/biometric/commands/:id error:', error);
    res.status(500).json({ error: 'Failed to fetch command status' });
  }
});

// ── GET /api/biometric/next-enroll-id?type=employee|student ─────────────────
router.get('/next-enroll-id', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const rawType = String(req.query.type ?? 'employee').trim().toLowerCase();
    const entityType: 'employee' | 'student' = rawType === 'student' ? 'student' : 'employee';
    const nextEnrollId = await getNextEnrollId(entityType);
    res.json({
      nextEnrollId,
      type: entityType,
      range: entityType === 'student' ? '10001+' : '1-9999',
    });
  } catch (error) {
    console.error('GET /api/biometric/next-enroll-id error:', error);
    res.status(500).json({ error: 'Failed to compute next Enroll ID' });
  }
});

// ── POST /api/biometric/enroll-remote — Queue ENROLL_FP on HR ADMS device ───
router.post('/enroll-remote', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const { employeeId, studentId, deviceSn, fingerIndex, biometricEnrollId } = req.body as {
      employeeId?: string;
      studentId?: string;
      deviceSn?: string;
      fingerIndex?: number | string;
      biometricEnrollId?: string;
    };

    const empId = String(employeeId ?? '').trim();
    const studId = String(studentId ?? '').trim();
    const sn = String(deviceSn ?? '').trim();
    const requestedPin = typeof biometricEnrollId === 'string' ? biometricEnrollId.trim() : '';
    const fidRaw = Number.parseInt(String(fingerIndex ?? 0), 10);
    const fid = Number.isFinite(fidRaw) ? Math.max(0, Math.min(9, fidRaw)) : 0;

    if ((!empId && !studId) || !sn) {
      return res.status(400).json({ error: 'کەسی دیاریکراو و ئامێری تۆمارکردن پێویستن' });
    }

    const device = await prisma.biometricDevice.findUnique({
      where: { serialNumber: sn },
      select: { serialNumber: true, name: true, isActive: true, isEnrollmentStation: true },
    });
    if (!device || !device.isActive) {
      return res.status(404).json({ error: 'ئامێری دیاریکراو نەدۆزرایەوە یان ناچالاکە' });
    }

    let pin: string | undefined;
    let displayName = '';
    if (studId) {
      const stud = await prisma.student.findUnique({
        where: { id: studId },
        select: { id: true, fullName: true, biometricEnrollId: true },
      });
      if (!stud) return res.status(404).json({ error: 'خوێندکار نەدۆزرایەوە' });
      pin = stud.biometricEnrollId?.trim();
      displayName = cleanAdmsField(stud.fullName);

      if (!pin) {
        const candidatePin = requestedPin || (await getNextEnrollId('student'));
        const avail = await checkGlobalEnrollIdAvailable(candidatePin, { studentId: stud.id });
        if ('conflictType' in avail) {
          return res.status(409).json({
            error: `ئەم Enroll ID=${candidatePin} پێشتر بۆ ${avail.conflictType === 'STUDENT' ? 'خوێندکار' : 'کارمەند'} (${avail.conflictName}) بەکارهێنراوە.`,
            code: 'DUPLICATE_ENROLL_ID',
          });
        }
        await prisma.student.update({
          where: { id: stud.id },
          data: { biometricEnrollId: candidatePin },
        });
        pin = candidatePin;
      }
    } else {
      const emp = await prisma.employee.findUnique({
        where: { id: empId },
        select: { id: true, firstName: true, lastName: true, biometricEnrollId: true, isActive: true },
      });
      if (!emp) return res.status(404).json({ error: 'کارمەند نەدۆزرایەوە' });
      pin = emp.biometricEnrollId?.trim();
      displayName = cleanAdmsField(`${emp.firstName} ${emp.lastName}`);

      if (!pin) {
        const candidatePin = requestedPin || (await getNextEnrollId('employee'));
        const avail = await checkGlobalEnrollIdAvailable(candidatePin, { employeeId: emp.id });
        if ('conflictType' in avail) {
          return res.status(409).json({
            error: `ئەم Enroll ID=${candidatePin} پێشتر بۆ ${avail.conflictType === 'STUDENT' ? 'خوێندکار' : 'کارمەند'} (${avail.conflictName}) بەکارهێنراوە.`,
            code: 'DUPLICATE_ENROLL_ID',
          });
        }
        await prisma.employee.update({
          where: { id: emp.id },
          data: { biometricEnrollId: candidatePin },
        });
        pin = candidatePin;
      }
    }

    // Ensure user metadata exists on the enrollment device before sending ENROLL_FP
    await prisma.deviceCommand.create({
      data: {
        deviceSn: device.serialNumber,
        commandType: 'DATA_UPDATE_USER',
        commandText: `DATA UPDATE USERINFO PIN=${pin}\tName=${displayName}\tPri=0\tPasswd=\tCard=\tGrp=1\tTZ=0000000100000000`,
        createdByUserId: req.user?.id ?? null,
      },
    });

    const enrollCmd = await prisma.deviceCommand.create({
      data: {
        deviceSn: device.serialNumber,
        commandType: 'ENROLL_FP',
        commandText: `ENROLL_FP PIN=${pin}\tFID=${fid}\tRETRY=3\tOVERWRITE=1`,
        createdByUserId: req.user?.id ?? null,
      },
    });

    res.status(201).json({
      commandId: enrollCmd.id,
      seq: enrollCmd.seq,
      commandType: enrollCmd.commandType,
      deviceSn: enrollCmd.deviceSn,
      deviceName: device.name,
      enrollId: pin,
      fingerIndex: fid,
      status: enrollCmd.status,
    });
  } catch (error) {
    console.error('POST /api/biometric/enroll-remote error:', error);
    res.status(500).json({ error: 'Failed to queue remote enrollment command' });
  }
});

// ── POST /api/biometric/enroll-usb — Save USB ZK8500R template & auto-sync ──
router.post('/enroll-usb', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const {
      employeeId,
      studentId,
      biometricEnrollId,
      templateBase64,
      fingerIndex,
      version,
      cardNo,
      autoSync = true,
    } = req.body as {
      employeeId?: string;
      studentId?: string;
      biometricEnrollId?: string;
      templateBase64?: string;
      fingerIndex?: number | string;
      version?: string;
      cardNo?: string;
      autoSync?: boolean;
    };

    const empId = String(employeeId ?? '').trim();
    const studId = String(studentId ?? '').trim();
    const requestedPin = typeof biometricEnrollId === 'string' ? biometricEnrollId.trim() : '';
    const cleanTpl = String(templateBase64 ?? '').trim();
    const cleanCard = cardNo !== undefined ? cleanAdmsField(cardNo) : undefined;

    if (!empId && !studId) {
      return res.status(400).json({ error: 'تکایە کارمەند یان خوێندکار دیاری بکە' });
    }
    if (!cleanTpl && !cleanCard) {
      return res.status(400).json({ error: 'پێویستە تێمپڵەیتی پەنجەمۆر یان ژمارەی کارت دابین بکرێت' });
    }

    let pin: string | undefined;
    let displayName = '';
    if (studId) {
      const stud = await prisma.student.findUnique({
        where: { id: studId },
        select: { id: true, fullName: true, biometricEnrollId: true },
      });
      if (!stud) return res.status(404).json({ error: 'خوێندکار نەدۆزرایەوە' });
      pin = stud.biometricEnrollId?.trim();
      displayName = stud.fullName;

      if (!pin) {
        const candidatePin = requestedPin || (await getNextEnrollId('student'));
        const avail = await checkGlobalEnrollIdAvailable(candidatePin, { studentId: stud.id });
        if ('conflictType' in avail) {
          return res.status(409).json({
            error: `ئەم Enroll ID=${candidatePin} پێشتر بۆ ${avail.conflictType === 'STUDENT' ? 'خوێندکار' : 'کارمەند'} (${avail.conflictName}) بەکارهێنراوە.`,
            code: 'DUPLICATE_ENROLL_ID',
          });
        }
        await prisma.student.update({
          where: { id: stud.id },
          data: { biometricEnrollId: candidatePin },
        });
        pin = candidatePin;
      }
    } else {
      const emp = await prisma.employee.findUnique({
        where: { id: empId },
        select: { id: true, firstName: true, lastName: true, biometricEnrollId: true },
      });
      if (!emp) return res.status(404).json({ error: 'کارمەند نەدۆزرایەوە' });
      pin = emp.biometricEnrollId?.trim();
      displayName = `${emp.firstName} ${emp.lastName}`;

      if (!pin) {
        const candidatePin = requestedPin || (await getNextEnrollId('employee'));
        const avail = await checkGlobalEnrollIdAvailable(candidatePin, { employeeId: emp.id });
        if ('conflictType' in avail) {
          return res.status(409).json({
            error: `ئەم Enroll ID=${candidatePin} پێشتر بۆ ${avail.conflictType === 'STUDENT' ? 'خوێندکار' : 'کارمەند'} (${avail.conflictName}) بەکارهێنراوە.`,
            code: 'DUPLICATE_ENROLL_ID',
          });
        }
        await prisma.employee.update({
          where: { id: emp.id },
          data: { biometricEnrollId: candidatePin },
        });
        pin = candidatePin;
      }
    }

    const result = await upsertUsbTemplateAndSync({
      enrollId: pin,
      employeeId: empId || null,
      studentId: studId || null,
      displayName,
      templateBase64: cleanTpl || null,
      fingerIndex,
      version: version || '10.0',
      cardNo: cleanCard,
      autoSync,
      createdByUserId: req.user?.id ?? null,
    });

    res.status(201).json(result);
  } catch (error: any) {
    if (error?.statusCode === 409) {
      return res.status(409).json({ error: error.message, code: 'ENROLL_ID_CONFLICT' });
    }
    console.error('POST /api/biometric/enroll-usb error:', error);
    res.status(500).json({ error: 'Failed to save USB biometric enrollment' });
  }
});

export default router;
