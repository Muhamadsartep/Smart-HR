import prisma from '../prisma.js';

export function cleanAdmsField(val: string | null | undefined): string {
  return String(val ?? '')
    .replace(/[\t\r\n]+/g, ' ')
    .trim();
}

export interface SyncCommandRow {
  deviceSn: string;
  commandType: string;
  commandText: string;
  createdByUserId: string | null;
}

export function buildUserSyncCommands(params: {
  deviceSns: string[];
  pin: string;
  displayName: string;
  privilege?: number;
  cardNo?: string | null;
  bio?: {
    fingerprintTemplates?: unknown;
    hasFace?: boolean;
    faceTemplate?: string | null;
    faceMajorVer?: string | null;
    faceMinorVer?: string | null;
    faceFormat?: string | null;
    userPicBase64?: string | null;
    userPicSize?: number | null;
  } | null;
  includeBiometrics?: boolean;
  createdByUserId?: string | null;
}): SyncCommandRow[] {
  const {
    deviceSns,
    pin,
    displayName,
    privilege = 0,
    cardNo,
    bio,
    includeBiometrics = true,
    createdByUserId = null,
  } = params;

  const cleanPin = pin.trim();
  if (!cleanPin || deviceSns.length === 0) return [];
  const safeName = cleanAdmsField(displayName);
  const safeCard = cleanAdmsField(cardNo);

  const toCreate: SyncCommandRow[] = [];

  for (const sn of deviceSns) {
    toCreate.push({
      deviceSn: sn,
      commandType: 'DATA_UPDATE_USER',
      commandText: `DATA UPDATE USERINFO PIN=${cleanPin}\tName=${safeName}\tPri=${privilege}\tPasswd=\tCard=${safeCard}\tGrp=1\tTZ=0000000100000000`,
      createdByUserId,
    });

    if (includeBiometrics && bio) {
      const fpList: Array<{
        fid?: number;
        tmp?: string;
        size?: number;
        valid?: number;
        majorVer?: string;
        minorVer?: string;
        format?: string;
      }> = Array.isArray(bio.fingerprintTemplates) ? (bio.fingerprintTemplates as any[]) : [];
      for (const fp of fpList) {
        if (!fp?.tmp) continue;
        const fid = fp.fid ?? 0;
        const valid = fp.valid ?? 1;
        const hasBiodataMeta = Boolean(fp.majorVer && fp.minorVer && fp.format !== undefined);
        if (hasBiodataMeta) {
          toCreate.push({
            deviceSn: sn,
            commandType: 'DATA_UPDATE_BIODATA',
            commandText: `DATA UPDATE BIODATA Pin=${cleanPin}\tNo=${fid}\tIndex=0\tValid=${valid}\tDuress=0\tType=1\tMajorVer=${fp.majorVer}\tMinorVer=${fp.minorVer}\tFormat=${fp.format}\tTmp=${fp.tmp}`,
            createdByUserId,
          });
        } else {
          toCreate.push({
            deviceSn: sn,
            commandType: 'DATA_UPDATE_FINGERTMP',
            commandText: `DATA UPDATE FINGERTMP PIN=${cleanPin}\tFID=${fid}\tSize=${fp.tmp.length}\tValid=${valid}\tTMP=${fp.tmp}`,
            createdByUserId,
          });
        }
      }

      if (bio.hasFace && bio.faceTemplate) {
        const major = bio.faceMajorVer || '58';
        const minor = bio.faceMinorVer || '12';
        const format = bio.faceFormat || '0';
        toCreate.push({
          deviceSn: sn,
          commandType: 'DATA_UPDATE_BIODATA',
          commandText: `DATA UPDATE BIODATA Pin=${cleanPin}\tNo=0\tIndex=0\tValid=1\tDuress=0\tType=9\tMajorVer=${major}\tMinorVer=${minor}\tFormat=${format}\tTmp=${bio.faceTemplate}`,
          createdByUserId,
        });
      }

      if (bio.userPicBase64) {
        const picSize = bio.userPicSize || bio.userPicBase64.length;
        toCreate.push({
          deviceSn: sn,
          commandType: 'DATA_UPDATE_USERPIC',
          commandText: `DATA UPDATE USERPIC PIN=${cleanPin}\tFileName=${cleanPin}.jpg\tSize=${picSize}\tContent=${bio.userPicBase64}`,
          createdByUserId,
        });
      }
    }
  }

  return toCreate;
}

/**
 * Returns the next non-overlapping numeric Enroll ID across both Employee and Student tables:
 * - employees: 1..9999
 * - students: 10001+
 */
export async function getNextEnrollId(entityType: 'employee' | 'student'): Promise<string> {
  const [emps, studs, bios] = await Promise.all([
    prisma.employee.findMany({
      where: { biometricEnrollId: { not: null } },
      select: { biometricEnrollId: true },
    }),
    prisma.student.findMany({
      where: { biometricEnrollId: { not: null } },
      select: { biometricEnrollId: true },
    }),
    prisma.employeeBiometric.findMany({
      select: { enrollId: true },
    }),
  ]);

  const used = new Set<number>();
  const collect = (raw: string | null | undefined) => {
    if (!raw) return;
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return;
    const num = Number.parseInt(trimmed, 10);
    if (Number.isSafeInteger(num) && num > 0) used.add(num);
  };
  for (const e of emps) collect(e.biometricEnrollId);
  for (const s of studs) collect(s.biometricEnrollId);
  for (const b of bios) collect(b.enrollId);

  if (entityType === 'student') {
    let next = 10001;
    while (used.has(next)) next++;
    return String(next);
  }

  for (let i = 1; i <= 9999; i++) {
    if (!used.has(i)) return String(i);
  }
  throw new Error('No available employee Enroll ID left in range 1..9999');
}

/**
 * Checks global uniqueness of biometricEnrollId across BOTH Employee and Student tables.
 */
export async function checkGlobalEnrollIdAvailable(
  pinRaw: string,
  exclude?: { employeeId?: string; studentId?: string },
): Promise<{ ok: true } | { ok: false; conflictType: 'EMPLOYEE' | 'STUDENT'; conflictName: string }> {
  const pin = pinRaw.trim();
  if (!pin) return { ok: true };

  const [empConflict, studentConflict] = await Promise.all([
    prisma.employee.findFirst({
      where: {
        biometricEnrollId: pin,
        ...(exclude?.employeeId ? { id: { not: exclude.employeeId } } : {}),
      },
      select: { id: true, firstName: true, lastName: true },
    }),
    prisma.student.findFirst({
      where: {
        biometricEnrollId: pin,
        ...(exclude?.studentId ? { id: { not: exclude.studentId } } : {}),
      },
      select: { id: true, fullName: true },
    }),
  ]);

  if (empConflict) {
    return {
      ok: false,
      conflictType: 'EMPLOYEE',
      conflictName: `${empConflict.firstName} ${empConflict.lastName}`,
    };
  }
  if (studentConflict) {
    return {
      ok: false,
      conflictType: 'STUDENT',
      conflictName: studentConflict.fullName,
    };
  }
  return { ok: true };
}

/**
 * Upserts a USB-captured fingerprint template (and/or cardNo) for an employee or student,
 * and optionally queues DATA UPDATE USERINFO + BIODATA to all active auto-sync devices.
 */
export async function upsertUsbTemplateAndSync(params: {
  enrollId: string;
  employeeId?: string | null;
  studentId?: string | null;
  displayName: string;
  templateBase64?: string | null;
  fingerIndex?: number | string;
  version?: string | null;
  cardNo?: string | null;
  autoSync?: boolean;
  createdByUserId?: string | null;
}): Promise<{
  ok: true;
  enrollId: string;
  fingerIndex: number;
  version: string;
  fingerprintCount: number;
  cardNo: string | null;
  queuedCount: number;
  deviceCount: number;
}> {
  const pin = params.enrollId.trim();
  const cleanTpl = String(params.templateBase64 ?? '').trim();
  const cleanCard = params.cardNo !== undefined && params.cardNo !== null ? cleanAdmsField(params.cardNo) : undefined;
  const fpVer = String(params.version ?? '').trim() || '10.0';
  const fidRaw = Number.parseInt(String(params.fingerIndex ?? 0), 10);
  const fid = Number.isFinite(fidRaw) ? Math.max(0, Math.min(9, fidRaw)) : 0;

  const existingByPin = await prisma.employeeBiometric.findUnique({ where: { enrollId: pin } });
  if (params.employeeId && existingByPin) {
    if ((existingByPin.employeeId && existingByPin.employeeId !== params.employeeId) || existingByPin.studentId) {
      const err: any = new Error(`ئەم Enroll ID=${pin} پێشتر بە کەسێکی ترەوە بەستراوە.`);
      err.statusCode = 409;
      throw err;
    }
  }
  if (params.studentId && existingByPin) {
    if ((existingByPin.studentId && existingByPin.studentId !== params.studentId) || existingByPin.employeeId) {
      const err: any = new Error(`ئەم Enroll ID=${pin} پێشتر بە کەسێکی ترەوە بەستراوە.`);
      err.statusCode = 409;
      throw err;
    }
  }

  const prevTemplates: Array<{ fid: number; size: number; valid: number; tmp: string }> =
    Array.isArray(existingByPin?.fingerprintTemplates)
      ? (existingByPin!.fingerprintTemplates as any[])
      : [];
  const nextTemplates = cleanTpl
    ? [
        ...prevTemplates.filter((t) => Number(t.fid) !== fid),
        { fid, size: cleanTpl.length, valid: 1, tmp: cleanTpl },
      ].sort((a, b) => Number(a.fid) - Number(b.fid))
    : prevTemplates;

  const safeName = cleanAdmsField(params.displayName);
  const saved = await prisma.employeeBiometric.upsert({
    where: { enrollId: pin },
    update: {
      ...(params.employeeId ? { employeeId: params.employeeId } : {}),
      ...(params.studentId ? { studentId: params.studentId } : {}),
      name: existingByPin?.name || safeName,
      ...(cleanTpl
        ? {
            hasFingerprint: true,
            fingerprintCount: nextTemplates.length,
            fingerprintTemplates: nextTemplates as any,
            fpVersion: fpVer,
          }
        : {}),
      ...(cleanCard !== undefined ? { cardNo: cleanCard || null } : {}),
      sourceDeviceSn: existingByPin?.sourceDeviceSn || 'USB_ZK8500R',
    },
    create: {
      enrollId: pin,
      employeeId: params.employeeId ?? null,
      studentId: params.studentId ?? null,
      name: safeName,
      privilege: 0,
      cardNo: cleanCard || null,
      hasFingerprint: Boolean(cleanTpl),
      fingerprintCount: nextTemplates.length,
      fingerprintTemplates: cleanTpl ? (nextTemplates as any) : undefined,
      fpVersion: cleanTpl ? fpVer : null,
      sourceDeviceSn: 'USB_ZK8500R',
    },
  });

  let queuedCount = 0;
  let deviceCount = 0;
  if (params.autoSync !== false) {
    const targetDevices = await prisma.biometricDevice.findMany({
      where: { isActive: true, autoSyncBiometrics: true },
      select: { serialNumber: true },
    });
    deviceCount = targetDevices.length;
    if (targetDevices.length > 0) {
      const cmds = buildUserSyncCommands({
        deviceSns: targetDevices.map((d) => d.serialNumber),
        pin,
        displayName: saved.name || safeName,
        privilege: saved.privilege ?? 0,
        cardNo: saved.cardNo,
        bio: saved,
        includeBiometrics: true,
        createdByUserId: params.createdByUserId ?? null,
      });
      if (cmds.length > 0) {
        const result = await prisma.deviceCommand.createMany({ data: cmds });
        queuedCount = result.count;
        console.log(
          `[USB auto-sync] Queued ${queuedCount} command(s) for PIN=${pin} -> ${targetDevices.length} active device(s)`,
        );
      }
    } else {
      console.warn(
        `[USB auto-sync] No active devices with autoSyncBiometrics=true found for PIN=${pin}`,
      );
    }
  }

  return {
    ok: true,
    enrollId: pin,
    fingerIndex: fid,
    version: fpVer,
    fingerprintCount: saved.fingerprintCount,
    cardNo: saved.cardNo,
    queuedCount,
    deviceCount,
  };
}

/**
 * When a new employee or student with a biometricEnrollId is created, automatically queue
 * DATA UPDATE USERINFO to all active HR enrollment stations (and any active
 * device with autoSyncBiometrics enabled).
 */
export async function queueAutoSyncForNewEmployee(params: {
  employeeId?: string;
  studentId?: string;
  enrollId: string;
  displayName: string;
  createdByUserId?: string | null;
}): Promise<number> {
  const { enrollId, displayName, createdByUserId = null } = params;
  const pin = enrollId.trim();
  if (!pin) return 0;

  const targetDevices = await prisma.biometricDevice.findMany({
    where: {
      isActive: true,
      OR: [{ isEnrollmentStation: true }, { autoSyncBiometrics: true }],
    },
    select: { serialNumber: true },
  });
  if (targetDevices.length === 0) return 0;

  const commands = buildUserSyncCommands({
    deviceSns: targetDevices.map((d) => d.serialNumber),
    pin,
    displayName,
    includeBiometrics: false,
    createdByUserId,
  });
  if (commands.length === 0) return 0;

  const res = await prisma.deviceCommand.createMany({ data: commands });
  return res.count;
}

/**
 * Whenever new FP, Face, or USERPIC templates arrive from an HR enrollment
 * station device, automatically propagate USERINFO + templates to all other
 * active devices with autoSyncBiometrics enabled (sn !== sourceSn).
 */
export async function queueAutoSyncFromEnrollmentStation(
  sourceSn: string,
  enrollIdRaw: string,
): Promise<number> {
  const pin = enrollIdRaw.trim();
  if (!sourceSn || !pin) return 0;

  try {
    const sourceDevice = await prisma.biometricDevice.findUnique({
      where: { serialNumber: sourceSn },
      select: { isEnrollmentStation: true },
    });
    if (!sourceDevice?.isEnrollmentStation) return 0;

    const targetDevices = await prisma.biometricDevice.findMany({
      where: {
        isActive: true,
        autoSyncBiometrics: true,
        serialNumber: { not: sourceSn },
      },
      select: { serialNumber: true },
    });
    if (targetDevices.length === 0) return 0;

    const bio = await prisma.employeeBiometric.findUnique({ where: { enrollId: pin } });
    if (!bio) return 0;

    let displayName = bio.name || pin;
    if (bio.studentId) {
      const stud = await prisma.student.findUnique({
        where: { id: bio.studentId },
        select: { fullName: true, status: true },
      });
      if (stud && stud.status !== 'ACTIVE') return 0;
      if (stud) displayName = stud.fullName;
    } else {
      const emp = bio.employeeId
        ? await prisma.employee.findUnique({
            where: { id: bio.employeeId },
            select: { firstName: true, lastName: true, isActive: true },
          })
        : await prisma.employee.findFirst({
            where: { biometricEnrollId: pin, isActive: true },
            select: { firstName: true, lastName: true, isActive: true },
          });
      if (emp && !emp.isActive) return 0;
      if (emp) displayName = `${emp.firstName} ${emp.lastName}`;
    }

    const commands = buildUserSyncCommands({
      deviceSns: targetDevices.map((d) => d.serialNumber),
      pin,
      displayName,
      privilege: bio.privilege ?? 0,
      cardNo: bio.cardNo,
      bio,
      includeBiometrics: true,
      createdByUserId: null,
    });
    if (commands.length === 0) return 0;

    const res = await prisma.deviceCommand.createMany({ data: commands });
    console.log(
      `[ADMS auto-sync] Queued ${res.count} command(s) for PIN=${pin} from station ${sourceSn} -> ${targetDevices.length} device(s)`,
    );
    return res.count;
  } catch (err) {
    console.error(`[ADMS auto-sync] Failed for source=${sourceSn} PIN=${pin}:`, err);
    return 0;
  }
}
