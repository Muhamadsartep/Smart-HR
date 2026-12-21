import express, { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { baghdadDayStart, rosterDayFilter } from '../businessLogic.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';
import { closeAttendancePunch, computeClockInDetails, resolveShiftWindow } from '../lib/attendancePunch.js';
import { closeIfOverdue } from '../services/attendanceAutomation.js';

const router = Router();

// ZKTeco ADMS devices push raw text/plain or untyped tab-separated payloads.
router.use(express.text({ type: '*/*', limit: '2mb' }));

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

async function touchDevice(sn: string) {
  return prisma.biometricDevice.upsert({
    where: { serialNumber: sn },
    update: { lastSeenAt: new Date() },
    create: {
      serialNumber: sn,
      name: `ZKTeco ${sn}`,
      isActive: true,
      lastSeenAt: new Date(),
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

    await touchDevice(sn);

    const config = [
      `GET OPTION FROM: ${sn}`,
      'ATTLOGStamp=None',
      'OPERLOGStamp=9999',
      'ATTPHOTOStamp=None',
      'ErrorDelay=30',
      'Delay=10',
      'TransTimes=00:00;14:05',
      'TransInterval=1',
      'TransFlag=1111000000',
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

// ── GET /iclock/getrequest — Device heartbeat ────────────────────────────────
router.get('/getrequest', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const sn = extractSn(req);
    if (sn) {
      await touchDevice(sn);
    }
    return res.type('text/plain').send('OK');
  } catch (err) {
    console.error('GET /iclock/getrequest error:', err);
    return res.status(500).type('text/plain').send('ERR');
  }
});

// ── POST /iclock/cdata — Live attendance push ────────────────────────────────
router.post('/cdata', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const sn = extractSn(req);
    if (!sn) {
      return res.status(400).type('text/plain').send('ERR: MISSING SN');
    }

    const table = String(req.query.table || '').trim().toUpperCase();
    const device = await touchDevice(sn);

    if (table !== 'ATTLOG' || !device.isActive) {
      return res.type('text/plain').send('OK');
    }

    const rawBody = typeof req.body === 'string' ? req.body : '';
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
      let rawPunch;
      try {
        rawPunch = await prisma.biometricRawPunch.create({
          data: {
            deviceSn: sn,
            enrollId: item.enrollId,
            punchTime: item.punchTime,
            inOutState: item.inOutState,
            verifyMode: item.verifyMode,
            processed: false,
          },
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          // Exact duplicate punch already recorded for this device/user/time
          continue;
        }
        throw err;
      }

      const employee = await prisma.employee.findFirst({
        where: {
          biometricEnrollId: item.enrollId,
          isActive: true,
          status: { not: 'SUSPENDED' },
        },
        select: { id: true, departmentId: true },
      });

      if (!employee) {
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

      if (!existing || !existing.checkIn) {
        const window = await resolveShiftWindow(employee.id, punchDay);
        const { resolvedShiftType, status, lateMinutes, mergedNotes } = computeClockInDetails({
          now: item.punchTime,
          window,
          baseNotes: [`biometric:${sn}`],
        });

        if (existing) {
          await prisma.attendance.update({
            where: { id: existing.id },
            data: {
              checkIn: item.punchTime,
              status,
              lateMinutes,
              breakMinutes: 0,
              excessBreakMinutes: 0,
              shiftType: resolvedShiftType,
              notes: mergedNotes,
            },
          });
        } else {
          try {
            await prisma.attendance.create({
              data: {
                employeeId: employee.id,
                date: punchDay,
                checkIn: item.punchTime,
                shiftType: resolvedShiftType,
                status,
                lateMinutes,
                breakMinutes: 0,
                excessBreakMinutes: 0,
                notes: mergedNotes,
                isOfflineRecord: false,
              } as any,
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

        await prisma.biometricRawPunch.update({
          where: { id: rawPunch.id },
          data: { employeeId: employee.id, processed: true, error: null },
        });
        processedCount++;
      } else if (!existing.checkOut) {
        if (Math.abs(item.punchTime.getTime() - existing.checkIn.getTime()) <= COOLDOWN_MS) {
          await prisma.biometricRawPunch.update({
            where: { id: rawPunch.id },
            data: { employeeId: employee.id, processed: true, error: 'DUPLICATE_COOLDOWN' },
          });
          continue;
        }
        if (item.punchTime.getTime() <= existing.checkIn.getTime()) {
          await prisma.biometricRawPunch.update({
            where: { id: rawPunch.id },
            data: { employeeId: employee.id, processed: true, error: 'PUNCH_BEFORE_CHECKIN' },
          });
          continue;
        }

        const overdue = await closeIfOverdue(existing, item.punchTime);
        if (overdue.closed) {
          await prisma.biometricRawPunch.update({
            where: { id: rawPunch.id },
            data: { employeeId: employee.id, processed: true, error: 'SHIFT_AUTO_CLOSED' },
          });
          continue;
        }

        await closeAttendancePunch({
          existing: {
            ...existing,
            checkIn: existing.checkIn,
          },
          now: item.punchTime,
        });

        await prisma.biometricRawPunch.update({
          where: { id: rawPunch.id },
          data: { employeeId: employee.id, processed: true, error: null },
        });
        processedCount++;
      } else {
        if (Math.abs(item.punchTime.getTime() - existing.checkOut.getTime()) <= COOLDOWN_MS) {
          await prisma.biometricRawPunch.update({
            where: { id: rawPunch.id },
            data: { employeeId: employee.id, processed: true, error: 'DUPLICATE_COOLDOWN' },
          });
        } else {
          await prisma.biometricRawPunch.update({
            where: { id: rawPunch.id },
            data: { employeeId: employee.id, processed: true, error: 'ALREADY_CLOCKED_OUT' },
          });
        }
      }
    }

    return res.type('text/plain').send(`OK: ${processedCount}`);
  } catch (err) {
    console.error('POST /iclock/cdata error:', err);
    return res.status(500).type('text/plain').send('ERR');
  }
});

export default router;
