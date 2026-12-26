import express, { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { baghdadDateKey, baghdadDayStart, rosterDayFilter } from '../businessLogic.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';
import { closeAttendancePunch, computeClockInDetails, resolveShiftWindow } from '../lib/attendancePunch.js';
import { closeIfOverdue } from '../services/attendanceAutomation.js';
import { queueAutoSyncFromEnrollmentStation } from '../lib/biometricSync.js';

const router = Router();

// ZKTeco ADMS devices push raw text/plain or untyped tab-separated payloads.
router.use(express.text({ type: '*/*', limit: '10mb' }));

const COOLDOWN_MS = 60_000;
const PUNCH_TIME_RE = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/;

function extractSn(req: Request): string {
  return String(req.query.SN || req.query.sn || '').trim();
}

function parseBaghdadPunchTime(raw: string): Date | null {
  const m = PUNCH_TIME_RE.exec(raw.trim());
  if (!m) return null;
  const timePart = m[2].length === 5 ? `${m[2]}:00` : m[2];
  const parsed = new Date(`${m[1]}T${timePart}+03:00`);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function parseOptionalInt(val: string | undefined): number | null {
  if (val === undefined) return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const n = Number.parseInt(trimmed, 10);
  return Number.isFinite(n) ? n : null;
}

function normalizeIp(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let ip = raw.trim();
  if (!ip) return null;
  // Strip IPv4-mapped IPv6 prefix (e.g. ::ffff:192.168.1.50)
  if (/^::ffff:/i.test(ip)) {
    ip = ip.slice(7);
  }
  if (ip === '::1') {
    return '127.0.0.1';
  }
  // Strip optional port suffix on IPv4 (e.g. 192.168.1.50:54321)
  const ipv4PortMatch = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(ip);
  if (ipv4PortMatch) {
    ip = ipv4PortMatch[1];
  }
  return ip.slice(0, 64) || null;
}

function extractClientIp(req: Request): string | null {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    const first = forwarded.split(',')[0];
    const normalized = normalizeIp(first);
    if (normalized) return normalized;
  } else if (Array.isArray(forwarded) && forwarded.length > 0) {
    const first = String(forwarded[0]).split(',')[0];
    const normalized = normalizeIp(first);
    if (normalized) return normalized;
  }
  return normalizeIp(req.ip || req.socket?.remoteAddress);
}

async function touchDevice(sn: string, ipAddress?: string | null) {
  return prisma.biometricDevice.upsert({
    where: { serialNumber: sn },
    update: {
      lastSeenAt: new Date(),
      ...(ipAddress ? { ipAddress } : {}),
    },
    create: {
      serialNumber: sn,
      name: `ZKTeco ${sn}`,
      isActive: true,
      lastSeenAt: new Date(),
      ipAddress: ipAddress ?? null,
    },
  });
}

// ── GET /iclock/cdata — Device handshake ─────────────────────────────────────
router.get('/cdata', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const sn = extractSn(req);
    if (!sn) {
      return res.status(400).type('text/plain').send('ERR: MISSING SN');
    }

    await touchDevice(sn, extractClientIp(req));

    const config = [
      `GET OPTION FROM: ${sn}`,
      'ATTLOGStamp=None',
      'OPERLOGStamp=0',
      'ATTPHOTOStamp=0',
      'BIOPHOTOStamp=0',
      'BIODATAStamp=0',
      'ErrorDelay=30',
      'Delay=10',
      'TransTimes=00:00;14:05',
      'TransInterval=1',
      'TransFlag=TransData AttLog\tOpLog\tAttPhoto\tEnrollUser\tChgUser\tEnrollFP\tChgFP\tUserPic\tBioPhoto\tBioData',
      'TimeZone=3',
      'Realtime=1',
      'Encrypt=None',
    ].join('\n');

    return res.type('text/plain').send(config);
  } catch (err) {
    console.error('GET /iclock/cdata error:', err);
    return res.status(500).type('text/plain').send('ERR');
  }
});

function parseKvPairs(text: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const part of text.split('\t')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim().toLowerCase();
    const val = part.slice(eqIdx + 1).trim();
    if (key) map[key] = val;
  }
  return map;
}

async function resolveGuardedEmployeeLink(
  enrollId: string,
  sn: string,
): Promise<{ ok: true; employeeId: string | null } | { ok: false }> {
  const existing = await prisma.employeeBiometric.findUnique({
    where: { enrollId },
    select: { employeeId: true, studentId: true },
  });
  // If bound to a student, keep employeeId null so student biometrics never merge into HR payroll
  if (existing?.studentId) {
    return { ok: true, employeeId: null };
  }
  const matchedEmp = await prisma.employee.findFirst({
    where: { biometricEnrollId: enrollId },
    select: { id: true },
  });
  const resolvedId = matchedEmp?.id ?? null;
  if (existing?.employeeId && resolvedId && existing.employeeId !== resolvedId) {
    console.warn(
      `[ADMS ${sn}] BLOCKED biometric merge for enrollId=${enrollId}: template bound to employeeId=${existing.employeeId}, but enrollId now maps to ${resolvedId}`,
    );
    return { ok: false };
  }
  return { ok: true, employeeId: existing?.employeeId ?? resolvedId };
}

async function upsertFpTemplate(
  enrollIdRaw: string,
  sn: string,
  fidRaw: string | undefined,
  tmp: string,
  sizeRaw?: string,
  validRaw?: string,
  fpVersionRaw?: string,
) {
  const enrollId = enrollIdRaw.trim();
  if (!enrollId || !tmp) return false;
  const guard = await resolveGuardedEmployeeLink(enrollId, sn);
  if (!guard.ok) return false;
  const fid = Number.parseInt(fidRaw ?? '0', 10) || 0;
  const size = Number.parseInt(sizeRaw ?? String(tmp.length), 10) || tmp.length;
  const valid = validRaw === undefined ? 1 : (Number.parseInt(validRaw, 10) || 0);
  const existing = await prisma.employeeBiometric.findUnique({ where: { enrollId } });
  const prevTemplates: Array<{ fid: number; size: number; valid: number; tmp: string }> =
    Array.isArray(existing?.fingerprintTemplates)
      ? (existing!.fingerprintTemplates as any[])
      : [];
  const filtered = prevTemplates.filter((t) => Number(t.fid) !== fid);
  filtered.push({ fid, size, valid, tmp });
  filtered.sort((a, b) => Number(a.fid) - Number(b.fid));

  const employeeId = guard.employeeId;
  await prisma.employeeBiometric.upsert({
    where: { enrollId },
    update: {
      employeeId,
      hasFingerprint: true,
      fingerprintCount: filtered.length,
      fingerprintTemplates: filtered as any,
      ...(fpVersionRaw ? { fpVersion: fpVersionRaw } : {}),
      sourceDeviceSn: sn,
    },
    create: {
      enrollId,
      employeeId,
      hasFingerprint: true,
      fingerprintCount: filtered.length,
      fingerprintTemplates: filtered as any,
      fpVersion: fpVersionRaw || null,
      sourceDeviceSn: sn,
    },
  });
  return true;
}

async function upsertFaceTemplate(
  enrollIdRaw: string,
  sn: string,
  tmp: string,
  meta?: { majorVer?: string; minorVer?: string; format?: string; forceVlFace?: boolean },
) {
  const enrollId = enrollIdRaw.trim();
  if (!enrollId || !tmp) return false;
  const guard = await resolveGuardedEmployeeLink(enrollId, sn);
  if (!guard.ok) return false;
  const employeeId = guard.employeeId;
  const majorNum = meta?.majorVer ? Number.parseInt(meta.majorVer, 10) : NaN;
  const isVlFace = Boolean(meta?.forceVlFace) || (Number.isFinite(majorNum) && majorNum >= 50);
  const vlVersion = meta?.majorVer
    ? `${meta.majorVer}${meta.minorVer ? `.${meta.minorVer}` : ''}`
    : null;
  await prisma.employeeBiometric.upsert({
    where: { enrollId },
    update: {
      ...(employeeId ? { employeeId } : {}),
      hasFace: true,
      faceTemplate: tmp,
      ...(meta?.majorVer !== undefined ? { faceMajorVer: meta.majorVer || null } : {}),
      ...(meta?.minorVer !== undefined ? { faceMinorVer: meta.minorVer || null } : {}),
      ...(meta?.format !== undefined ? { faceFormat: meta.format || null } : {}),
      ...(isVlFace ? { hasVlFace: true, ...(vlVersion ? { vlFaceVersion: vlVersion } : {}) } : {}),
      sourceDeviceSn: sn,
    },
    create: {
      enrollId,
      employeeId,
      hasFace: true,
      faceTemplate: tmp,
      faceMajorVer: meta?.majorVer || null,
      faceMinorVer: meta?.minorVer || null,
      faceFormat: meta?.format || null,
      hasVlFace: isVlFace,
      vlFaceVersion: isVlFace ? vlVersion : null,
      sourceDeviceSn: sn,
    },
  });
  return true;
}

async function upsertPalmTemplate(enrollIdRaw: string, sn: string, tmp: string) {
  const enrollId = enrollIdRaw.trim();
  if (!enrollId || !tmp) return false;
  const guard = await resolveGuardedEmployeeLink(enrollId, sn);
  if (!guard.ok) return false;
  const employeeId = guard.employeeId;
  await prisma.employeeBiometric.upsert({
    where: { enrollId },
    update: {
      ...(employeeId ? { employeeId } : {}),
      hasPalm: true,
      palmCount: 1,
      palmTemplate: tmp,
      sourceDeviceSn: sn,
    },
    create: {
      enrollId,
      employeeId,
      hasPalm: true,
      palmCount: 1,
      palmTemplate: tmp,
      sourceDeviceSn: sn,
    },
  });
  return true;
}

async function upsertUserInfo(enrollIdRaw: string, sn: string, kv: Record<string, string>) {
  const enrollId = enrollIdRaw.trim();
  if (!enrollId) return false;
  const guard = await resolveGuardedEmployeeLink(enrollId, sn);
  if (!guard.ok) return false;
  const employeeId = guard.employeeId;
  const pri = parseOptionalInt(kv.pri ?? kv.privilege);
  await prisma.employeeBiometric.upsert({
    where: { enrollId },
    update: {
      ...(employeeId ? { employeeId } : {}),
      ...(kv.name !== undefined && kv.name !== '' ? { name: kv.name } : {}),
      ...(pri !== null ? { privilege: pri } : {}),
      ...(kv.passwd !== undefined ? { password: kv.passwd || null } : {}),
      ...(kv.card !== undefined ? { cardNo: kv.card || null } : {}),
      sourceDeviceSn: sn,
    },
    create: {
      enrollId,
      employeeId,
      name: kv.name || null,
      privilege: pri ?? 0,
      password: kv.passwd || null,
      cardNo: kv.card || null,
      sourceDeviceSn: sn,
    },
  });
  return true;
}

async function syncDeviceFaceQty(sn: string): Promise<void> {
  const [dev, storedFaceCount] = await Promise.all([
    prisma.biometricDevice.findUnique({ where: { serialNumber: sn }, select: { faceQty: true } }),
    prisma.employeeBiometric.count({
      where: {
        sourceDeviceSn: sn,
        OR: [{ hasFace: true }, { hasVlFace: true }, { userPicBase64: { not: null } }],
      },
    }),
  ]);
  if (!dev) return;
  if (storedFaceCount > dev.faceQty) {
    await prisma.biometricDevice.update({
      where: { serialNumber: sn },
      data: { faceQty: storedFaceCount },
    });
  }
}

async function upsertUserPic(enrollIdRaw: string, sn: string, content: string, sizeRaw?: string) {
  const enrollId = enrollIdRaw.trim();
  if (!enrollId || !content) return false;
  const guard = await resolveGuardedEmployeeLink(enrollId, sn);
  if (!guard.ok) return false;
  const employeeId = guard.employeeId;
  const size = parseOptionalInt(sizeRaw) ?? content.length;
  await prisma.employeeBiometric.upsert({
    where: { enrollId },
    update: {
      ...(employeeId ? { employeeId } : {}),
      userPicBase64: content,
      userPicSize: size,
      userPicRegisteredAt: new Date(),
      hasFace: true,
      hasVlFace: true,
      sourceDeviceSn: sn,
    },
    create: {
      enrollId,
      employeeId,
      userPicBase64: content,
      userPicSize: size,
      userPicRegisteredAt: new Date(),
      hasFace: true,
      hasVlFace: true,
      sourceDeviceSn: sn,
    },
  });
  await syncDeviceFaceQty(sn);
  return true;
}

async function upsertBioPhoto(
  enrollIdRaw: string,
  sn: string,
  content: string,
  meta?: { size?: string; majorVer?: string; minorVer?: string; format?: string },
) {
  const enrollId = enrollIdRaw.trim();
  if (!enrollId || !content) return false;
  const guard = await resolveGuardedEmployeeLink(enrollId, sn);
  if (!guard.ok) return false;
  const employeeId = guard.employeeId;
  const size = parseOptionalInt(meta?.size) ?? content.length;
  const vlVersion = meta?.majorVer
    ? `${meta.majorVer}${meta.minorVer ? `.${meta.minorVer}` : ''}`
    : '58.0';
  await prisma.employeeBiometric.upsert({
    where: { enrollId },
    update: {
      ...(employeeId ? { employeeId } : {}),
      userPicBase64: content,
      userPicSize: size,
      userPicRegisteredAt: new Date(),
      hasFace: true,
      hasVlFace: true,
      vlFaceVersion: vlVersion,
      ...(meta?.majorVer !== undefined ? { faceMajorVer: meta.majorVer || null } : {}),
      ...(meta?.minorVer !== undefined ? { faceMinorVer: meta.minorVer || null } : {}),
      ...(meta?.format !== undefined ? { faceFormat: meta.format || null } : {}),
      sourceDeviceSn: sn,
    },
    create: {
      enrollId,
      employeeId,
      userPicBase64: content,
      userPicSize: size,
      userPicRegisteredAt: new Date(),
      hasFace: true,
      hasVlFace: true,
      vlFaceVersion: vlVersion,
      faceMajorVer: meta?.majorVer || null,
      faceMinorVer: meta?.minorVer || null,
      faceFormat: meta?.format || null,
      sourceDeviceSn: sn,
    },
  });
  await syncDeviceFaceQty(sn);
  return true;
}

async function processOperlogBatch(sn: string, rawBody: string): Promise<number> {
  let count = 0;
  const syncPins = new Set<string>();
  for (const rawLine of rawBody.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const upper = line.toUpperCase();

    if (upper.startsWith('USER ')) {
      const kv = parseKvPairs(line.slice(5));
      const enrollId = kv.pin || '';
      if (await upsertUserInfo(enrollId, sn, kv)) count++;
    } else if (upper.startsWith('FP ')) {
      const kv = parseKvPairs(line.slice(3));
      const enrollId = kv.pin || '';
      const tmp = kv.tmp || '';
      const fpVer = kv.majorver ? `${kv.majorver}${kv.minorver ? `.${kv.minorver}` : ''}` : kv.ver;
      if (await upsertFpTemplate(enrollId, sn, kv.fid ?? kv.no, tmp, kv.size, kv.valid, fpVer)) {
        count++;
        syncPins.add(enrollId.trim());
      }
    } else if (upper.startsWith('FACE ')) {
      const kv = parseKvPairs(line.slice(5));
      const enrollId = kv.pin || '';
      const tmp = kv.tmp || '';
      if (await upsertFaceTemplate(enrollId, sn, tmp)) {
        count++;
        syncPins.add(enrollId.trim());
      }
    } else if (upper.startsWith('PALM ')) {
      const kv = parseKvPairs(line.slice(5));
      const enrollId = kv.pin || '';
      const tmp = kv.tmp || '';
      if (await upsertPalmTemplate(enrollId, sn, tmp)) {
        count++;
        syncPins.add(enrollId.trim());
      }
    } else if (upper.startsWith('BIODATA ')) {
      const kv = parseKvPairs(line.slice(8));
      const enrollId = kv.pin || '';
      const bioType = kv.type || '';
      const tmp = kv.tmp || '';
      if (bioType === '9') {
        if (
          await upsertFaceTemplate(enrollId, sn, tmp, {
            majorVer: kv.majorver,
            minorVer: kv.minorver,
            format: kv.format,
            forceVlFace: true,
          })
        ) {
          count++;
          syncPins.add(enrollId.trim());
        }
      } else if (bioType === '8') {
        if (await upsertPalmTemplate(enrollId, sn, tmp)) {
          count++;
          syncPins.add(enrollId.trim());
        }
      } else if (bioType === '1' || bioType === '2') {
        const fpVer = kv.majorver ? `${kv.majorver}${kv.minorver ? `.${kv.minorver}` : ''}` : kv.ver;
        if (await upsertFpTemplate(enrollId, sn, kv.no ?? kv.index ?? kv.fid, tmp, kv.size, kv.valid, fpVer)) {
          count++;
          syncPins.add(enrollId.trim());
        }
      }
    } else if (upper.startsWith('BIOPHOTO ')) {
      const kv = parseKvPairs(line.slice(9));
      const enrollId = kv.pin || '';
      const content = kv.content || kv.tmp || '';
      if (
        await upsertBioPhoto(enrollId, sn, content, {
          size: kv.size,
          majorVer: kv.majorver,
          minorVer: kv.minorver,
          format: kv.format,
        })
      ) {
        count++;
        syncPins.add(enrollId.trim());
      }
    } else if (upper.startsWith('USERPIC ')) {
      const kv = parseKvPairs(line.slice(8));
      const enrollId = kv.pin || '';
      const content = kv.content || '';
      if (await upsertUserPic(enrollId, sn, content, kv.size)) {
        count++;
        syncPins.add(enrollId.trim());
      }
    }
  }
  await syncDeviceFaceQty(sn);
  for (const pin of syncPins) {
    await queueAutoSyncFromEnrollmentStation(sn, pin);
  }
  return count;
}

async function processBiodataBatch(sn: string, rawBody: string): Promise<number> {
  let count = 0;
  const syncPins = new Set<string>();
  for (const rawLine of rawBody.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const body = /^BIODATA\s+/i.test(line) ? line.replace(/^BIODATA\s+/i, '') : line;
    const kv = parseKvPairs(body);
    const enrollId = kv.pin || '';
    const bioType = kv.type || '9';
    const tmp = kv.tmp || '';
    if (!enrollId || !tmp) continue;
    if (bioType === '9') {
      if (
        await upsertFaceTemplate(enrollId, sn, tmp, {
          majorVer: kv.majorver,
          minorVer: kv.minorver,
          format: kv.format,
          forceVlFace: true,
        })
      ) {
        count++;
        syncPins.add(enrollId.trim());
      }
    } else if (bioType === '8') {
      if (await upsertPalmTemplate(enrollId, sn, tmp)) {
        count++;
        syncPins.add(enrollId.trim());
      }
    } else {
      const fpVer = kv.majorver ? `${kv.majorver}${kv.minorver ? `.${kv.minorver}` : ''}` : kv.ver;
      if (await upsertFpTemplate(enrollId, sn, kv.no ?? kv.index ?? kv.fid, tmp, kv.size, kv.valid, fpVer)) {
        count++;
        syncPins.add(enrollId.trim());
      }
    }
  }
  for (const pin of syncPins) {
    await queueAutoSyncFromEnrollmentStation(sn, pin);
  }
  return count;
}

async function processUserpicBatch(sn: string, rawBody: string): Promise<number> {
  let count = 0;
  const syncPins = new Set<string>();
  for (const rawLine of rawBody.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const body = /^USERPIC\s+/i.test(line) ? line.replace(/^USERPIC\s+/i, '') : line;
    const kv = parseKvPairs(body);
    const enrollId = kv.pin || '';
    const content = kv.content || '';
    if (await upsertUserPic(enrollId, sn, content, kv.size)) {
      count++;
      syncPins.add(enrollId.trim());
    }
  }
  for (const pin of syncPins) {
    await queueAutoSyncFromEnrollmentStation(sn, pin);
  }
  return count;
}

async function processBiophotoBatch(sn: string, rawBody: string): Promise<number> {
  let count = 0;
  const syncPins = new Set<string>();
  for (const rawLine of rawBody.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const body = /^BIOPHOTO\s+/i.test(line) ? line.replace(/^BIOPHOTO\s+/i, '') : line;
    const kv = parseKvPairs(body);
    const enrollId = kv.pin || '';
    const content = kv.content || kv.tmp || '';
    if (
      await upsertBioPhoto(enrollId, sn, content, {
        size: kv.size,
        majorVer: kv.majorver,
        minorVer: kv.minorver,
        format: kv.format,
      })
    ) {
      count++;
      syncPins.add(enrollId.trim());
    }
  }
  for (const pin of syncPins) {
    await queueAutoSyncFromEnrollmentStation(sn, pin);
  }
  return count;
}

// ── GET /iclock/getrequest — Device heartbeat & command dispatch ─────────────
router.get('/getrequest', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const sn = extractSn(req);
    if (!sn) {
      return res.type('text/plain').send('OK');
    }

    const device = await touchDevice(sn, extractClientIp(req));
    if (!device.isActive) {
      return res.type('text/plain').send('OK');
    }

    // Dispatch up to 5 oldest PENDING commands as C:<seq>:<commandText>
    const pending = await prisma.deviceCommand.findMany({
      where: { deviceSn: sn, status: 'PENDING' },
      orderBy: { seq: 'asc' },
      take: 5,
    });

    if (pending.length === 0) {
      return res.type('text/plain').send('OK');
    }

    const ids = pending.map((c) => c.id);
    await prisma.deviceCommand.updateMany({
      where: { id: { in: ids }, status: 'PENDING' },
      data: { status: 'SENT', sentAt: new Date() },
    });

    const payload = pending.map((c) => `C:${c.seq}:${c.commandText}`).join('\n') + '\n';
    return res.type('text/plain').send(payload);
  } catch (err) {
    console.error('GET /iclock/getrequest error:', err);
    return res.status(500).type('text/plain').send('ERR');
  }
});

// ── POST /iclock/devicecmd — Device command ACK receiver ─────────────────────
router.post('/devicecmd', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const sn = extractSn(req);
    if (sn) {
      await touchDevice(sn, extractClientIp(req));
    }

    const rawBody = typeof req.body === 'string' ? req.body : '';
    for (const rawLine of rawBody.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;

      const params = new URLSearchParams(line);
      const idRaw = params.get('ID') || params.get('id');
      const returnRaw = params.get('Return') ?? params.get('return');
      const seq = idRaw ? Number.parseInt(idRaw, 10) : NaN;
      const returnCode = returnRaw !== null ? Number.parseInt(returnRaw, 10) : NaN;

      if (!Number.isFinite(seq)) continue;
      const rc = Number.isFinite(returnCode) ? returnCode : -1;

      await prisma.deviceCommand.updateMany({
        where: {
          seq,
          ...(sn ? { deviceSn: sn } : {}),
        },
        data: {
          status: rc === 0 ? 'ACK_OK' : 'ACK_ERROR',
          returnCode: rc,
          rawAck: line.slice(0, 500),
          ackedAt: new Date(),
        },
      });

      // Capture optional INFO telemetry counts reported in devicecmd payload
      if (sn) {
        const fpCount = parseOptionalInt(
          params.get('FPCount') ?? params.get('~FPCount') ?? params.get('fpcount') ?? undefined,
        );
        const reportedFaceCount = parseOptionalInt(
          params.get('FaceCount') ?? params.get('~FaceCount') ?? params.get('facecount') ?? undefined,
        );
        const biophotoCount = parseOptionalInt(
          params.get('BiophotoCount') ??
            params.get('BioPhotoCount') ??
            params.get('~BioPhotoCount') ??
            params.get('biophotocount') ??
            undefined,
        );
        const palmCount = parseOptionalInt(
          params.get('PalmCount') ?? params.get('~PalmCount') ?? params.get('palmcount') ?? undefined,
        );
        const txCount = parseOptionalInt(
          params.get('TransactionCount') ??
            params.get('~TransactionCount') ??
            params.get('transactioncount') ??
            undefined,
        );
        const fw = params.get('FWVersion') ?? params.get('fwversion');
        const faceCount =
          reportedFaceCount !== null || biophotoCount !== null
            ? Math.max(reportedFaceCount ?? 0, biophotoCount ?? 0)
            : null;
        if (
          fpCount !== null ||
          faceCount !== null ||
          palmCount !== null ||
          txCount !== null ||
          fw
        ) {
          await prisma.biometricDevice.updateMany({
            where: { serialNumber: sn },
            data: {
              ...(fpCount !== null ? { fpQty: fpCount } : {}),
              ...(faceCount !== null ? { faceQty: faceCount } : {}),
              ...(palmCount !== null ? { palmQty: palmCount } : {}),
              ...(txCount !== null ? { transactionQty: txCount } : {}),
              ...(fw ? { firmwareVersion: fw.slice(0, 80) } : {}),
            },
          });
          await syncDeviceFaceQty(sn);
        }
      }
    }

    return res.type('text/plain').send('OK');
  } catch (err) {
    console.error('POST /iclock/devicecmd error:', err);
    return res.status(500).type('text/plain').send('ERR');
  }
});

// ── POST /iclock/cdata — Live attendance / operlog / biodata / userpic push ──
router.post('/cdata', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const sn = extractSn(req);
    if (!sn) {
      return res.status(400).type('text/plain').send('ERR: MISSING SN');
    }

    const table = String(req.query.table || '').trim().toUpperCase();
    const device = await touchDevice(sn, extractClientIp(req));

    if (!device.isActive) {
      return res.type('text/plain').send('OK');
    }

    const rawBody = typeof req.body === 'string' ? req.body : '';

    if (table !== 'ATTLOG') {
      const preview = rawBody.slice(0, 250).replace(/[\r\n]+/g, ' \\n ');
      console.log(`[ADMS ${sn}] table=${table || 'UNKNOWN'} len=${rawBody.length} preview="${preview}"`);
    }

    if (table === 'OPERLOG') {
      const processed = await processOperlogBatch(sn, rawBody);
      return res.type('text/plain').send(`OK: ${processed}`);
    }
    if (table === 'BIODATA') {
      const processed = await processBiodataBatch(sn, rawBody);
      await syncDeviceFaceQty(sn);
      return res.type('text/plain').send(`OK: ${processed}`);
    }
    if (table === 'BIOPHOTO') {
      const processed = await processBiophotoBatch(sn, rawBody);
      return res.type('text/plain').send(`OK: ${processed}`);
    }
    if (table === 'USERPIC') {
      const processed = await processUserpicBatch(sn, rawBody);
      return res.type('text/plain').send(`OK: ${processed}`);
    }

    if (table !== 'ATTLOG') {
      return res.type('text/plain').send('OK');
    }
    const parsedLines: Array<{
      enrollId: string;
      punchTime: Date;
      inOutState: number | null;
      verifyMode: number | null;
    }> = [];

    for (const rawLine of rawBody.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split('\t');
      const enrollId = (parts[0] || '').trim();
      const punchTime = parts[1] ? parseBaghdadPunchTime(parts[1]) : null;
      if (!enrollId || !punchTime) continue;

      parsedLines.push({
        enrollId,
        punchTime,
        inOutState: parseOptionalInt(parts[2]),
        verifyMode: parseOptionalInt(parts[3]),
      });
    }

    // Process chronologically so a batched clock-in + clock-out pairs cleanly.
    parsedLines.sort((a, b) => a.punchTime.getTime() - b.punchTime.getTime());

    let processedCount = 0;

    for (const item of parsedLines) {
      const inserted = await prisma.biometricRawPunch.createMany({
        data: [
          {
            deviceSn: sn,
            enrollId: item.enrollId,
            punchTime: item.punchTime,
            inOutState: item.inOutState,
            verifyMode: item.verifyMode,
            processed: false,
          },
        ],
        skipDuplicates: true,
      });
      if (inserted.count === 0) {
        // Exact duplicate punch already recorded for this device/user/time
        continue;
      }
      const rawPunch = await prisma.biometricRawPunch.findUnique({
        where: {
          deviceSn_enrollId_punchTime: {
            deviceSn: sn,
            enrollId: item.enrollId,
            punchTime: item.punchTime,
          },
        },
      });
      if (!rawPunch) continue;

      const employee = await prisma.employee.findFirst({
        where: {
          biometricEnrollId: item.enrollId,
          isActive: true,
          status: { not: 'SUSPENDED' },
        },
        select: { id: true, departmentId: true },
      });

      if (!employee) {
        // Check if this punch belongs to a Student — log cleanly without creating HR payroll Attendance
        const student = await prisma.student.findFirst({
          where: { biometricEnrollId: item.enrollId },
          select: { id: true },
        });
        if (student) {
          await prisma.biometricRawPunch.update({
            where: { id: rawPunch.id },
            data: { studentId: student.id, processed: true, error: null },
          });
          processedCount++;
          continue;
        }

        await prisma.biometricRawPunch.update({
          where: { id: rawPunch.id },
          data: { error: 'UNMAPPED_ENROLL_ID' },
        });
        continue;
      }

      // Enforce 60-second duplicate-scan cooldown per employee
      const recentProcessed = await prisma.biometricRawPunch.findFirst({
        where: {
          id: { not: rawPunch.id },
          employeeId: employee.id,
          processed: true,
          error: null,
          punchTime: {
            gte: new Date(item.punchTime.getTime() - COOLDOWN_MS),
            lte: new Date(item.punchTime.getTime() + COOLDOWN_MS),
          },
        },
        select: { id: true },
      });

      if (recentProcessed) {
        await prisma.biometricRawPunch.update({
          where: { id: rawPunch.id },
          data: { employeeId: employee.id, processed: true, error: 'DUPLICATE_COOLDOWN' },
        });
        continue;
      }

      const punchDay = baghdadDayStart(item.punchTime);

      // Handle live open overnight/24h shift from an earlier day via closeIfOverdue
      const openPastShift = await prisma.attendance.findFirst({
        where: {
          employeeId: employee.id,
          date: { lt: punchDay },
          checkIn: { not: null },
          checkOut: null,
        },
        orderBy: { checkIn: 'desc' },
        include: {
          breaks: true,
          employee: { select: { departmentId: true } },
        },
      });

      if (openPastShift && openPastShift.checkIn) {
        const pastRes = await closeIfOverdue(openPastShift, item.punchTime);
        if (!pastRes.closed && item.punchTime.getTime() > openPastShift.checkIn.getTime()) {
          if (item.punchTime.getTime() - openPastShift.checkIn.getTime() <= COOLDOWN_MS) {
            await prisma.biometricRawPunch.update({
              where: { id: rawPunch.id },
              data: { employeeId: employee.id, processed: true, error: 'DUPLICATE_COOLDOWN' },
            });
            continue;
          }
          await closeAttendancePunch({
            existing: {
              ...openPastShift,
              checkIn: openPastShift.checkIn,
            },
            now: item.punchTime,
          });
          await prisma.biometricRawPunch.update({
            where: { id: rawPunch.id },
            data: { employeeId: employee.id, processed: true, error: null },
          });
          processedCount++;
          continue;
        }
      }

      const existing = await prisma.attendance.findFirst({
        where: { employeeId: employee.id, date: rosterDayFilter(punchDay) },
        include: { breaks: true },
      });

      const window = await resolveShiftWindow(employee.id, punchDay);

      // Mark this raw punch as processed BEFORE reading the full day's punch set
      // so multi-punch recomputation (2, 4, 6+ punches) always sees every punch.
      await prisma.biometricRawPunch.update({
        where: { id: rawPunch.id },
        data: { employeeId: employee.id, processed: true, error: null },
      });

      // Read all valid processed punches for this employee on the exact Baghdad calendar day
      const dayKey = baghdadDateKey(item.punchTime);
      const baghdadDayBegin = new Date(`${dayKey}T00:00:00.000+03:00`);
      const baghdadDayEnd = new Date(baghdadDayBegin.getTime() + 24 * 60 * 60 * 1000);
      const dayPunchesRaw = await prisma.biometricRawPunch.findMany({
        where: {
          employeeId: employee.id,
          processed: true,
          error: null,
          punchTime: { gte: baghdadDayBegin, lt: baghdadDayEnd },
        },
        orderBy: { punchTime: 'asc' },
        select: { punchTime: true },
      });

      // Defensive cooldown dedupe on the chronological list
      const punches: Date[] = [];
      for (const row of dayPunchesRaw) {
        const prev = punches[punches.length - 1];
        if (!prev || row.punchTime.getTime() - prev.getTime() > COOLDOWN_MS) {
          punches.push(row.punchTime);
        }
      }

      const firstPunch = punches[0] ?? item.punchTime;
      const lastPunch = punches.length >= 2 ? punches[punches.length - 1] : null;

      // Compute total break minutes from intermediate out/in pairs:
      // e.g. 4 punches [IN, BRK_OUT, BRK_IN, OUT] -> pair (1 -> 2)
      //      6 punches [IN, OUT1, IN1, OUT2, IN2, OUT] -> pairs (1 -> 2) + (3 -> 4)
      let pairBreakMinutes = 0;
      if (window.multiPunchMode === 'FIRST_LAST_WITH_BREAKS' && punches.length >= 4) {
        for (let i = 1; i + 1 < punches.length - 1; i += 2) {
          const outTime = punches[i].getTime();
          const inTime = punches[i + 1].getTime();
          if (inTime > outTime) {
            pairBreakMinutes += Math.round((inTime - outTime) / 60000);
          }
        }
      }

      // Preserve manually entered breaks when only 1–2 punches exist on the day;
      // once 4+ multi-punches exist, intermediate out/in pairs drive breakMinutes.
      const effectiveBreakMinutes =
        punches.length >= 4 && window.multiPunchMode === 'FIRST_LAST_WITH_BREAKS'
          ? pairBreakMinutes
          : (existing?.breakMinutes ?? 0);

      const { resolvedShiftType, status: arrivalStatus, lateMinutes, mergedNotes } = computeClockInDetails({
        now: firstPunch,
        window,
        baseNotes: [`biometric:${sn}`],
      });

      if (!existing || !existing.checkIn) {
        let attendanceRow = existing;
        if (attendanceRow) {
          attendanceRow = await prisma.attendance.update({
            where: { id: attendanceRow.id },
            data: {
              checkIn: firstPunch,
              status: arrivalStatus,
              lateMinutes,
              breakMinutes: effectiveBreakMinutes,
              excessBreakMinutes: 0,
              shiftType: resolvedShiftType,
              notes: mergedNotes,
            },
            include: { breaks: true },
          });
        } else {
          try {
            attendanceRow = await prisma.attendance.create({
              data: {
                employeeId: employee.id,
                date: punchDay,
                checkIn: firstPunch,
                shiftType: resolvedShiftType,
                status: arrivalStatus,
                lateMinutes,
                breakMinutes: 0,
                excessBreakMinutes: 0,
                notes: mergedNotes,
                isOfflineRecord: false,
              } as any,
              include: { breaks: true },
            });
          } catch (createErr: any) {
            if (createErr?.code === 'P2002') {
              await prisma.biometricRawPunch.update({
                where: { id: rawPunch.id },
                data: { employeeId: employee.id, processed: true, error: 'DUPLICATE_COOLDOWN' },
              });
              continue;
            }
            throw createErr;
          }
        }

        if (lastPunch && attendanceRow) {
          await closeAttendancePunch({
            existing: {
              ...attendanceRow,
              checkIn: firstPunch,
              lateMinutes,
              status: arrivalStatus,
              breakMinutes: effectiveBreakMinutes,
            },
            now: lastPunch,
          });
        }
        processedCount++;
      } else {
        // 2nd, 3rd, 4th, 5th, 6th+ punch of the day: NEVER ignore as ALREADY_CLOCKED_OUT.
        // Recompute checkIn (first), checkOut (last), intermediate break pairs, and excessBreakMinutes.
        if (lastPunch) {
          await closeAttendancePunch({
            existing: {
              ...existing,
              checkIn: firstPunch,
              lateMinutes,
              status: arrivalStatus,
              breakMinutes: effectiveBreakMinutes,
            },
            now: lastPunch,
            extraUpdateData: {
              checkIn: firstPunch,
              shiftType: resolvedShiftType,
              ...(punches.length >= 4 && window.multiPunchMode === 'FIRST_LAST_WITH_BREAKS'
                ? { breakMinutes: effectiveBreakMinutes }
                : {}),
            },
          });
        } else {
          await prisma.attendance.update({
            where: { id: existing.id },
            data: {
              checkIn: firstPunch,
              lateMinutes,
              status: arrivalStatus,
              shiftType: resolvedShiftType,
            },
          });
        }
        processedCount++;
      }
    }

    return res.type('text/plain').send(`OK: ${processedCount}`);
  } catch (err) {
    console.error('POST /iclock/cdata error:', err);
    return res.status(500).type('text/plain').send('ERR');
  }
});

export default router;
