import { Router, Request, Response, NextFunction } from 'express';
import {
  InstallmentStatus,
  StudentPaymentMethod,
  StudentStatus,
} from '@prisma/client';
import prisma from '../prisma.js';
import { isDriverRole, isHrManager, isStrictAdmin } from '../middleware/rbac.js';
import { baghdadDayStart } from '../businessLogic.js';
import {
  checkGlobalEnrollIdAvailable,
  getNextEnrollId,
  queueAutoSyncForNewEmployee,
  upsertUsbTemplateAndSync,
} from '../lib/biometricSync.js';
import { generateUniqueStudentCode } from '../lib/ensureStudents.js';

const router = Router();

function resolveTenantId(req: Request): string {
  return (req.user as any)?.tenantId || 'default';
}

function canManageStudents(req: Request): boolean {
  if (isDriverRole(req)) return false;
  return (
    isStrictAdmin(req) ||
    isHrManager(req) ||
    req.user?.customPermissions?.['action:students:manage'] === true ||
    req.user?.customPermissions?.['page:students'] === true
  );
}

function requireStudentsAccess(req: Request, res: Response, next: NextFunction) {
  if (isDriverRole(req)) {
    return res.status(403).json({
      error: 'Forbidden: DRIVER accounts cannot access students or tuition modules.',
      code: 'DRIVER_RESTRICTED',
    });
  }
  const roleName = (req.user?.roleName || req.user?.role || '').toUpperCase();
  const isAccounting = roleName === 'ACCOUNTING' || roleName === 'ACCOUNTANT';
  if (
    isStrictAdmin(req) ||
    isHrManager(req) ||
    isAccounting ||
    req.user?.customPermissions?.['page:students'] === true
  ) {
    return next();
  }
  return res.status(403).json({ error: 'Forbidden: students module access required.' });
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeEffectiveStatus(
  amount: number,
  paidAmount: number,
  dueDate: Date,
  todayStart: Date,
): InstallmentStatus {
  if (paidAmount >= amount - 0.009) return InstallmentStatus.PAID;
  if (dueDate.getTime() < todayStart.getTime()) return InstallmentStatus.OVERDUE;
  if (paidAmount > 0.009) return InstallmentStatus.PARTIAL;
  return InstallmentStatus.PENDING;
}

function computeFeeSummary(
  installments: Array<{ amount: number; paidAmount: number; dueDate: Date }>,
  todayStart: Date,
) {
  let netTotal = 0;
  let totalPaid = 0;
  let overdueCount = 0;
  let overdueAmount = 0;

  for (const inst of installments) {
    netTotal += inst.amount;
    totalPaid += inst.paidAmount;
    const eff = computeEffectiveStatus(inst.amount, inst.paidAmount, inst.dueDate, todayStart);
    if (eff === InstallmentStatus.OVERDUE) {
      overdueCount++;
      overdueAmount += Math.max(0, inst.amount - inst.paidAmount);
    }
  }

  netTotal = roundMoney(netTotal);
  totalPaid = roundMoney(totalPaid);
  const remaining = roundMoney(Math.max(0, netTotal - totalPaid));
  overdueAmount = roundMoney(overdueAmount);

  let paymentStatus: 'NO_PLAN' | 'PAID' | 'OVERDUE' | 'OWING' = 'NO_PLAN';
  if (installments.length === 0) paymentStatus = 'NO_PLAN';
  else if (remaining <= 0.009) paymentStatus = 'PAID';
  else if (overdueCount > 0) paymentStatus = 'OVERDUE';
  else paymentStatus = 'OWING';

  return { netTotal, totalPaid, remaining, overdueCount, overdueAmount, paymentStatus };
}

function parseStudentStatus(raw: unknown): StudentStatus {
  const s = String(raw || 'ACTIVE').toUpperCase().trim();
  if (s === 'INACTIVE') return StudentStatus.INACTIVE;
  if (s === 'GRADUATED') return StudentStatus.GRADUATED;
  return StudentStatus.ACTIVE;
}

function parsePaymentMethod(raw: unknown): StudentPaymentMethod {
  const s = String(raw || 'CASH').toUpperCase().trim();
  if (s === 'CARD') return StudentPaymentMethod.CARD;
  if (s === 'TRANSFER') return StudentPaymentMethod.TRANSFER;
  return StudentPaymentMethod.CASH;
}

function addMonthsSafe(base: Date, monthsToAdd: number): Date {
  const d = new Date(base.getTime());
  const targetMonth = d.getUTCMonth() + monthsToAdd;
  const targetDay = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(targetMonth);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(targetDay, lastDay));
  return d;
}

async function syncTransportPassenger(
  tx: any,
  student: {
    id: string;
    fullName: string;
    guardianName: string;
    guardianPhone: string;
    status: StudentStatus;
  },
  routeId: string | null | undefined,
  stopId: string | null | undefined,
) {
  if (routeId === undefined) {
    // Route not explicitly changed: still keep existing passenger metadata in sync
    const existing = await tx.studentPassenger.findUnique({ where: { studentId: student.id } });
    if (existing) {
      await tx.studentPassenger.update({
        where: { id: existing.id },
        data: {
          studentName: student.fullName,
          guardianName: student.guardianName,
          guardianPhone: student.guardianPhone,
          isActive: student.status === StudentStatus.ACTIVE,
        },
      });
    }
    return;
  }

  const trimmedRouteId = routeId ? String(routeId).trim() : '';
  if (!trimmedRouteId) {
    await tx.studentPassenger.deleteMany({ where: { studentId: student.id } });
    return;
  }

  const trimmedStopId = stopId ? String(stopId).trim() : null;
  await tx.studentPassenger.upsert({
    where: { studentId: student.id },
    update: {
      routeId: trimmedRouteId,
      stopId: trimmedStopId,
      studentName: student.fullName,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      isActive: student.status === StudentStatus.ACTIVE,
    },
    create: {
      studentId: student.id,
      routeId: trimmedRouteId,
      stopId: trimmedStopId,
      studentName: student.fullName,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      isActive: student.status === StudentStatus.ACTIVE,
    },
  });
}

router.use(requireStudentsAccess);

// ═════════════════════════════════════════════════════════════════════════════
// 1. CLASSES CRUD
// ═════════════════════════════════════════════════════════════════════════════

router.get('/classes', async (req: Request, res: Response) => {
  try {
    const tenantId = resolveTenantId(req);
    const academicYear = req.query.academicYear ? String(req.query.academicYear).trim() : undefined;

    const classes = await prisma.schoolClass.findMany({
      where: {
        tenantId,
        ...(academicYear && { academicYear }),
      },
      include: {
        _count: { select: { students: true } },
        students: {
          where: { status: StudentStatus.ACTIVE },
          select: { id: true },
        },
      },
      orderBy: [{ academicYear: 'desc' }, { name: 'asc' }, { section: 'asc' }],
    });

    const data = classes.map((c) => {
      const totalStudents = c._count.students;
      const activeStudents = c.students.length;
      const capacityUsagePct = c.capacity > 0 ? Math.min(100, Math.round((totalStudents / c.capacity) * 100)) : 0;
      const { students: _ignored, ...rest } = c;
      return {
        ...rest,
        totalStudents,
        activeStudents,
        capacityUsagePct,
      };
    });

    res.json(data);
  } catch (error) {
    console.error('GET /students/classes error:', error);
    res.status(500).json({ error: 'Failed to load classes' });
  }
});

router.get('/classes/:id', async (req: Request, res: Response) => {
  try {
    const tenantId = resolveTenantId(req);
    const id = String(req.params.id);
    const todayStart = baghdadDayStart(new Date());

    const cls = await prisma.schoolClass.findFirst({
      where: { id, tenantId },
      include: {
        students: {
          orderBy: { fullName: 'asc' },
          include: {
            transportPassenger: {
              include: {
                route: { select: { id: true, name: true, code: true } },
                stop: { select: { id: true, name: true, scheduledTime: true } },
              },
            },
            installments: {
              select: { amount: true, paidAmount: true, dueDate: true },
            },
          },
        },
      },
    });
    if (!cls) return res.status(404).json({ error: 'Class not found' });

    const students = cls.students.map((s) => ({
      ...s,
      feeSummary: computeFeeSummary(s.installments, todayStart),
    }));

    res.json({
      ...cls,
      totalStudents: students.length,
      capacityUsagePct: cls.capacity > 0 ? Math.min(100, Math.round((students.length / cls.capacity) * 100)) : 0,
      students,
    });
  } catch (error) {
    console.error('GET /students/classes/:id error:', error);
    res.status(500).json({ error: 'Failed to load class details' });
  }
});

router.post('/classes', async (req: Request, res: Response) => {
  if (!canManageStudents(req)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const tenantId = resolveTenantId(req);
    const { name, section, academicYear, capacity, homeroomTeacher, isActive } = req.body || {};
    if (!name || !String(name).trim() || !academicYear || !String(academicYear).trim()) {
      return res.status(400).json({ error: 'ناوی پۆل و ساڵی خوێندن پێویستن' });
    }
    const cap = Number(capacity);
    const created = await prisma.schoolClass.create({
      data: {
        tenantId,
        name: String(name).trim(),
        section: section ? String(section).trim() : 'A',
        academicYear: String(academicYear).trim(),
        capacity: Number.isFinite(cap) && cap > 0 ? Math.round(cap) : 30,
        homeroomTeacher: homeroomTeacher ? String(homeroomTeacher).trim() : null,
        isActive: isActive !== false,
      },
      include: { _count: { select: { students: true } } },
    });
    res.status(201).json({ ...created, totalStudents: 0, capacityUsagePct: 0 });
  } catch (error) {
    console.error('POST /students/classes error:', error);
    res.status(500).json({ error: 'Failed to create class' });
  }
});

router.put('/classes/:id', async (req: Request, res: Response) => {
  if (!canManageStudents(req)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const tenantId = resolveTenantId(req);
    const id = String(req.params.id);
    const existing = await prisma.schoolClass.findFirst({ where: { id, tenantId } });
    if (!existing) return res.status(404).json({ error: 'Class not found' });

    const { name, section, academicYear, capacity, homeroomTeacher, isActive } = req.body || {};
    const cap = capacity !== undefined ? Number(capacity) : undefined;
    const updated = await prisma.schoolClass.update({
      where: { id },
      data: {
        ...(name !== undefined && { name: String(name).trim() }),
        ...(section !== undefined && { section: String(section).trim() || 'A' }),
        ...(academicYear !== undefined && { academicYear: String(academicYear).trim() }),
        ...(cap !== undefined && Number.isFinite(cap) && cap > 0 && { capacity: Math.round(cap) }),
        ...(homeroomTeacher !== undefined && {
          homeroomTeacher: homeroomTeacher ? String(homeroomTeacher).trim() : null,
        }),
        ...(isActive !== undefined && { isActive: Boolean(isActive) }),
      },
      include: { _count: { select: { students: true } } },
    });
    res.json(updated);
  } catch (error) {
    console.error('PUT /students/classes/:id error:', error);
    res.status(500).json({ error: 'Failed to update class' });
  }
});

router.delete('/classes/:id', async (req: Request, res: Response) => {
  if (!canManageStudents(req)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const tenantId = resolveTenantId(req);
    const id = String(req.params.id);
    const cls = await prisma.schoolClass.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { students: true } } },
    });
    if (!cls) return res.status(404).json({ error: 'Class not found' });
    if (cls._count.students > 0) {
      return res.status(409).json({
        error: 'ناتوانیت ئەم پۆلە بسڕیتەوە چونکە خوێندکاری تێدایە. سەرەتا خوێندکارەکان بگوازەوە بۆ پۆلێکی تر.',
      });
    }
    await prisma.schoolClass.delete({ where: { id } });
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /students/classes/:id error:', error);
    res.status(500).json({ error: 'Failed to delete class' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. FINANCE SUMMARY & INSTALLMENT PAYMENTS (declared before /:id)
// ═════════════════════════════════════════════════════════════════════════════

router.get('/finance/summary', async (req: Request, res: Response) => {
  try {
    const tenantId = resolveTenantId(req);
    const filter = String(req.query.filter || 'ALL').toUpperCase();
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    const todayStart = baghdadDayStart(new Date());

    const [totalStudents, installments] = await Promise.all([
      prisma.student.count({
        where: {
          tenantId,
          status: StudentStatus.ACTIVE,
          ...(classId ? { classId } : {}),
        },
      }),
      prisma.studentInstallment.findMany({
        where: {
          tenantId,
          ...(classId ? { student: { is: { classId } } } : {}),
        },
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              studentCode: true,
              guardianName: true,
              guardianPhone: true,
              schoolClass: { select: { id: true, name: true, section: true } },
            },
          },
          feePlan: { select: { id: true, academicYear: true, netTotal: true } },
        },
        orderBy: [{ dueDate: 'asc' }, { installmentNumber: 'asc' }],
      }),
    ]);

    let totalExpected = 0;
    let totalCollected = 0;
    let overdueInstallmentsCount = 0;
    let overdueAmount = 0;

    const staleOverdueIds: string[] = [];

    const enriched = installments.map((inst) => {
      const effectiveStatus = computeEffectiveStatus(
        inst.amount,
        inst.paidAmount,
        inst.dueDate,
        todayStart,
      );
      if (effectiveStatus === InstallmentStatus.OVERDUE && inst.status !== InstallmentStatus.OVERDUE) {
        staleOverdueIds.push(inst.id);
      }
      const remaining = roundMoney(Math.max(0, inst.amount - inst.paidAmount));
      totalExpected += inst.amount;
      totalCollected += inst.paidAmount;
      if (effectiveStatus === InstallmentStatus.OVERDUE) {
        overdueInstallmentsCount++;
        overdueAmount += remaining;
      }
      return {
        ...inst,
        status: effectiveStatus,
        remaining,
      };
    });

    // Persist newly-overdue status asynchronously (non-blocking best-effort)
    if (staleOverdueIds.length > 0) {
      prisma.studentInstallment
        .updateMany({
          where: { id: { in: staleOverdueIds } },
          data: { status: InstallmentStatus.OVERDUE },
        })
        .catch(() => {});
    }

    const filtered = enriched.filter((inst) => {
      if (filter === 'OVERDUE') return inst.status === InstallmentStatus.OVERDUE;
      if (filter === 'UNPAID') return inst.status !== InstallmentStatus.PAID;
      return true;
    });

    totalExpected = roundMoney(totalExpected);
    totalCollected = roundMoney(totalCollected);
    const totalRemaining = roundMoney(Math.max(0, totalExpected - totalCollected));
    overdueAmount = roundMoney(overdueAmount);

    res.json({
      kpis: {
        totalStudents,
        totalExpected,
        totalCollected,
        totalRemaining,
        overdueInstallmentsCount,
        overdueAmount,
      },
      installments: filtered,
    });
  } catch (error) {
    console.error('GET /students/finance/summary error:', error);
    res.status(500).json({ error: 'Failed to load finance summary' });
  }
});

router.post('/installments/:installmentId/pay', async (req: Request, res: Response) => {
  if (!canManageStudents(req)) {
    const roleName = (req.user?.roleName || req.user?.role || '').toUpperCase();
    if (roleName !== 'ACCOUNTING' && roleName !== 'ACCOUNTANT') {
      return res.status(403).json({ error: 'Forbidden' });
    }
  }
  try {
    const tenantId = resolveTenantId(req);
    const installmentId = String(req.params.installmentId);
    const { amount, paymentMethod, receiptNumber, paidAt, notes } = req.body || {};

    const payAmount = roundMoney(Number(amount));
    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      return res.status(400).json({ error: 'بڕی پارەدان دەبێت لە سفر گەورەتر بێت' });
    }

    const method = parsePaymentMethod(paymentMethod);
    const parsedPaidAt = paidAt ? new Date(paidAt) : new Date();
    const validPaidAt = isNaN(parsedPaidAt.getTime()) ? new Date() : parsedPaidAt;
    const todayStart = baghdadDayStart(new Date());

    const result = await prisma.$transaction(async (tx) => {
      const inst = await tx.studentInstallment.findFirst({
        where: { id: installmentId, tenantId },
      });
      if (!inst) {
        return { error: 'Installment not found', status: 404 as const };
      }

      const remaining = roundMoney(Math.max(0, inst.amount - inst.paidAmount));
      if (remaining <= 0.009) {
        return { error: 'ئەم قستە بە تەواوی دراوە', status: 400 as const };
      }
      if (payAmount > remaining + 0.009) {
        return {
          error: `بڕی پارەدان (${payAmount}) زیاترە لە بڕی ماوە (${remaining})`,
          status: 400 as const,
        };
      }

      const newPaidAmount = roundMoney(inst.paidAmount + payAmount);
      const newStatus = computeEffectiveStatus(inst.amount, newPaidAmount, inst.dueDate, todayStart);

      const payment = await tx.studentPayment.create({
        data: {
          tenantId,
          installmentId: inst.id,
          studentId: inst.studentId,
          amount: payAmount,
          paymentMethod: method,
          receiptNumber: receiptNumber ? String(receiptNumber).trim() : null,
          paidAt: validPaidAt,
          recordedByUserId: req.user?.id ?? null,
          notes: notes ? String(notes).trim() : null,
        },
      });

      const updatedInstallment = await tx.studentInstallment.update({
        where: { id: inst.id },
        data: {
          paidAmount: newPaidAmount,
          status: newStatus,
        },
      });

      return { payment, installment: updatedInstallment, status: 201 as const };
    });

    if ('error' in result) {
      return res.status(result.status).json({ error: result.error });
    }

    res.status(201).json({
      payment: result.payment,
      installment: {
        ...result.installment,
        remaining: roundMoney(Math.max(0, result.installment.amount - result.installment.paidAmount)),
      },
    });
  } catch (error) {
    console.error('POST /students/installments/:installmentId/pay error:', error);
    res.status(500).json({ error: 'Failed to record payment' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. STUDENT FEE PLAN & INSTALLMENTS
// ═════════════════════════════════════════════════════════════════════════════

router.post('/:studentId/fee-plan', async (req: Request, res: Response) => {
  if (!canManageStudents(req)) {
    const roleName = (req.user?.roleName || req.user?.role || '').toUpperCase();
    if (roleName !== 'ACCOUNTING' && roleName !== 'ACCOUNTANT') {
      return res.status(403).json({ error: 'Forbidden' });
    }
  }
  try {
    const tenantId = resolveTenantId(req);
    const studentId = String(req.params.studentId);
    const {
      academicYear,
      tuitionAmount,
      transportFee,
      discountAmount,
      installmentCount,
      firstDueDate,
      dueDates,
      notes,
    } = req.body || {};

    const student = await prisma.student.findFirst({ where: { id: studentId, tenantId } });
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const year = academicYear ? String(academicYear).trim() : '2026-2027';
    const tuition = roundMoney(Math.max(0, Number(tuitionAmount) || 0));
    const transport = roundMoney(Math.max(0, Number(transportFee) || 0));
    const discount = roundMoney(Math.max(0, Number(discountAmount) || 0));
    const netTotal = roundMoney(Math.max(0, tuition + transport - discount));

    if (netTotal <= 0) {
      return res.status(400).json({ error: 'کۆی گشتی کرێ دەبێت لە سفر زیاتر بێت' });
    }

    const n = Math.max(1, Math.min(12, Math.round(Number(installmentCount) || 1)));
    const startDate = firstDueDate ? new Date(firstDueDate) : baghdadDayStart(new Date());
    const validStart = isNaN(startDate.getTime()) ? baghdadDayStart(new Date()) : startDate;
    const todayStart = baghdadDayStart(new Date());

    const result = await prisma.$transaction(async (tx) => {
      const existingPlan = await tx.studentFeePlan.findUnique({
        where: { tenantId_studentId_academicYear: { tenantId, studentId, academicYear: year } },
        include: {
          installments: {
            include: { _count: { select: { payments: true } } },
          },
        },
      });

      if (existingPlan) {
        const hasPayments = existingPlan.installments.some(
          (i) => i.paidAmount > 0.009 || i._count.payments > 0,
        );
        if (hasPayments) {
          return {
            error:
              'ناتوانیت قستەکانی ئەم ساڵە دوبارە دابەش بکەیتەوە چونکە پارەدان تۆمارکراوە.',
            status: 409 as const,
          };
        }
        await tx.studentInstallment.deleteMany({ where: { feePlanId: existingPlan.id } });
      }

      const plan = await tx.studentFeePlan.upsert({
        where: { tenantId_studentId_academicYear: { tenantId, studentId, academicYear: year } },
        update: {
          tuitionAmount: tuition,
          transportFee: transport,
          discountAmount: discount,
          netTotal,
          notes: notes !== undefined ? (notes ? String(notes).trim() : null) : undefined,
        },
        create: {
          tenantId,
          studentId,
          academicYear: year,
          tuitionAmount: tuition,
          transportFee: transport,
          discountAmount: discount,
          netTotal,
          notes: notes ? String(notes).trim() : null,
        },
      });

      // Exact split ensuring sum(installments.amount) === netTotal
      const baseAmount = Math.floor((netTotal / n) * 100) / 100;
      let allocated = 0;

      const rows = Array.from({ length: n }).map((_, idx) => {
        const isLast = idx === n - 1;
        const amt = isLast ? roundMoney(netTotal - allocated) : baseAmount;
        allocated = roundMoney(allocated + amt);

        let due = addMonthsSafe(validStart, idx);
        if (Array.isArray(dueDates) && dueDates[idx]) {
          const customDue = new Date(dueDates[idx]);
          if (!isNaN(customDue.getTime())) due = customDue;
        }

        const status = computeEffectiveStatus(amt, 0, due, todayStart);
        return {
          tenantId,
          feePlanId: plan.id,
          studentId,
          installmentNumber: idx + 1,
          title: `قستی ${idx + 1}`,
          dueDate: due,
          amount: amt,
          paidAmount: 0,
          status,
        };
      });

      await tx.studentInstallment.createMany({ data: rows });
      const installments = await tx.studentInstallment.findMany({
        where: { feePlanId: plan.id },
        orderBy: { installmentNumber: 'asc' },
      });

      return { feePlan: plan, installments, status: 201 as const };
    });

    if ('error' in result) {
      return res.status(result.status).json({ error: result.error });
    }

    res.status(201).json({
      feePlan: result.feePlan,
      installments: result.installments.map((i) => ({
        ...i,
        remaining: roundMoney(Math.max(0, i.amount - i.paidAmount)),
      })),
    });
  } catch (error) {
    console.error('POST /students/:studentId/fee-plan error:', error);
    res.status(500).json({ error: 'Failed to save fee plan' });
  }
});

router.get('/:studentId/installments', async (req: Request, res: Response) => {
  try {
    const tenantId = resolveTenantId(req);
    const studentId = String(req.params.studentId);
    const todayStart = baghdadDayStart(new Date());

    const student = await prisma.student.findFirst({
      where: { id: studentId, tenantId },
      include: {
        schoolClass: { select: { id: true, name: true, section: true, academicYear: true } },
        transportPassenger: {
          include: {
            route: { select: { id: true, name: true, code: true } },
            stop: { select: { id: true, name: true } },
          },
        },
        feePlans: { orderBy: { academicYear: 'desc' } },
        installments: {
          orderBy: [{ dueDate: 'asc' }, { installmentNumber: 'asc' }],
          include: {
            payments: { orderBy: { paidAt: 'desc' } },
          },
        },
        payments: {
          orderBy: { paidAt: 'desc' },
          include: {
            installment: { select: { installmentNumber: true, title: true } },
          },
        },
      },
    });
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const installments = student.installments.map((inst) => ({
      ...inst,
      status: computeEffectiveStatus(inst.amount, inst.paidAmount, inst.dueDate, todayStart),
      remaining: roundMoney(Math.max(0, inst.amount - inst.paidAmount)),
    }));

    const feeSummary = computeFeeSummary(installments, todayStart);

    res.json({
      student: {
        id: student.id,
        fullName: student.fullName,
        studentCode: student.studentCode,
        guardianName: student.guardianName,
        guardianPhone: student.guardianPhone,
        schoolClass: student.schoolClass,
        transportPassenger: student.transportPassenger,
      },
      feePlan: student.feePlans[0] ?? null,
      feePlans: student.feePlans,
      installments,
      payments: student.payments,
      feeSummary,
    });
  } catch (error) {
    console.error('GET /students/:studentId/installments error:', error);
    res.status(500).json({ error: 'Failed to load installments' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. STUDENTS CRUD (with automatic StudentPassenger bus sync)
// ═════════════════════════════════════════════════════════════════════════════

router.get('/', async (req: Request, res: Response) => {
  try {
    const tenantId = resolveTenantId(req);
    const classId = req.query.classId ? String(req.query.classId).trim() : undefined;
    const routeId = req.query.routeId ? String(req.query.routeId).trim() : undefined;
    const statusParam = req.query.status ? String(req.query.status).toUpperCase().trim() : undefined;
    const paymentStatusFilter = req.query.paymentStatus
      ? String(req.query.paymentStatus).toUpperCase().trim()
      : undefined;
    const search = req.query.search ? String(req.query.search).trim() : undefined;
    const todayStart = baghdadDayStart(new Date());

    const students = await prisma.student.findMany({
      where: {
        tenantId,
        ...(classId && { classId }),
        ...(statusParam &&
          ['ACTIVE', 'INACTIVE', 'GRADUATED'].includes(statusParam) && {
            status: statusParam as StudentStatus,
          }),
        ...(routeId && {
          transportPassenger: { is: { routeId } },
        }),
        ...(search && {
          OR: [
            { fullName: { contains: search, mode: 'insensitive' } },
            { studentCode: { contains: search, mode: 'insensitive' } },
            { biometricEnrollId: { contains: search, mode: 'insensitive' } },
            { guardianName: { contains: search, mode: 'insensitive' } },
            { guardianPhone: { contains: search, mode: 'insensitive' } },
          ],
        }),
      },
      include: {
        schoolClass: { select: { id: true, name: true, section: true, academicYear: true } },
        transportPassenger: {
          include: {
            route: { select: { id: true, name: true, code: true } },
            stop: { select: { id: true, name: true, scheduledTime: true } },
          },
        },
        installments: {
          select: { amount: true, paidAmount: true, dueDate: true },
        },
      },
      orderBy: [{ fullName: 'asc' }],
    });

    const mapped = students
      .map((s) => {
        const feeSummary = computeFeeSummary(s.installments, todayStart);
        const { installments: _ignored, ...rest } = s;
        return {
          ...rest,
          feeSummary,
        };
      })
      .filter((s) => {
        if (!paymentStatusFilter || paymentStatusFilter === 'ALL') return true;
        if (paymentStatusFilter === 'OWING') {
          return s.feeSummary.paymentStatus === 'OWING' || s.feeSummary.paymentStatus === 'OVERDUE';
        }
        return s.feeSummary.paymentStatus === paymentStatusFilter;
      });

    res.json(mapped);
  } catch (error) {
    console.error('GET /students error:', error);
    res.status(500).json({ error: 'Failed to load students' });
  }
});

router.post('/', async (req: Request, res: Response) => {
  if (!canManageStudents(req)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const tenantId = resolveTenantId(req);
    const {
      studentCode,
      biometricEnrollId,
      fullName,
      classId,
      guardianName,
      guardianPhone,
      secondaryPhone,
      address,
      status,
      notes,
      routeId,
      stopId,
      usbTemplateBase64,
      fingerIndex,
      cardNo,
      fpVersion,
      autoSyncBiometrics,
    } = req.body || {};

    if (!fullName || !String(fullName).trim() || !classId || !guardianName || !guardianPhone) {
      return res.status(400).json({
        error: 'ناوی خوێندکار، پۆل، ناوی سەرپەرشتیار و ژمارە تەلەفۆن پێویستن',
      });
    }

    const hasUsbPayload =
      (typeof usbTemplateBase64 === 'string' && usbTemplateBase64.trim() !== '') ||
      (typeof cardNo === 'string' && cardNo.trim() !== '');

    let cleanBiometricEnrollId =
      typeof biometricEnrollId === 'string' && biometricEnrollId.trim() !== ''
        ? biometricEnrollId.trim()
        : null;

    if (!cleanBiometricEnrollId && hasUsbPayload) {
      cleanBiometricEnrollId = await getNextEnrollId('student');
    }

    if (cleanBiometricEnrollId) {
      const avail = await checkGlobalEnrollIdAvailable(cleanBiometricEnrollId);
      if ('conflictType' in avail) {
        return res.status(409).json({
          error: `ئەم Enroll ID=${cleanBiometricEnrollId} پێشتر بۆ ${avail.conflictType === 'STUDENT' ? 'خوێندکار' : 'کارمەند'} (${avail.conflictName}) بەکارهێنراوە.`,
          code: 'DUPLICATE_ENROLL_ID',
        });
      }
    }

    const cls = await prisma.schoolClass.findFirst({
      where: { id: String(classId), tenantId },
    });
    if (!cls) return res.status(400).json({ error: 'پۆلی دیاریکراو نەدۆزرایەوە' });

    const resolvedStudentCode =
      studentCode && String(studentCode).trim()
        ? String(studentCode).trim()
        : await generateUniqueStudentCode();

    const created = await prisma.$transaction(async (tx) => {
      const student = await tx.student.create({
        data: {
          tenantId,
          studentCode: resolvedStudentCode,
          biometricEnrollId: cleanBiometricEnrollId,
          fullName: String(fullName).trim(),
          classId: cls.id,
          guardianName: String(guardianName).trim(),
          guardianPhone: String(guardianPhone).trim(),
          secondaryPhone: secondaryPhone ? String(secondaryPhone).trim() : null,
          address: address ? String(address).trim() : null,
          status: parseStudentStatus(status),
          notes: notes ? String(notes).trim() : null,
        },
      });

      if (routeId) {
        await syncTransportPassenger(tx, student, String(routeId), stopId ?? null);
      }

      return tx.student.findUnique({
        where: { id: student.id },
        include: {
          schoolClass: { select: { id: true, name: true, section: true, academicYear: true } },
          transportPassenger: {
            include: {
              route: { select: { id: true, name: true, code: true } },
              stop: { select: { id: true, name: true, scheduledTime: true } },
            },
          },
        },
      });
    });

    if (created && cleanBiometricEnrollId) {
      try {
        const hasUsbData =
          (typeof usbTemplateBase64 === 'string' && usbTemplateBase64.trim() !== '') ||
          (typeof cardNo === 'string' && cardNo.trim() !== '');
        if (hasUsbData) {
          await upsertUsbTemplateAndSync({
            enrollId: cleanBiometricEnrollId,
            studentId: created.id,
            displayName: created.fullName,
            templateBase64: usbTemplateBase64,
            fingerIndex,
            version: fpVersion || '10.0',
            cardNo,
            autoSync: autoSyncBiometrics !== false,
            createdByUserId: req.user?.id ?? null,
          });
        } else if (autoSyncBiometrics !== false) {
          await queueAutoSyncForNewEmployee({
            studentId: created.id,
            enrollId: cleanBiometricEnrollId,
            displayName: created.fullName,
            createdByUserId: req.user?.id ?? null,
          });
        }
      } catch (syncErr) {
        console.warn('[POST /students] Biometric sync skipped:', syncErr);
      }
    }

    res.status(201).json({
      ...created,
      feeSummary: {
        netTotal: 0,
        totalPaid: 0,
        remaining: 0,
        overdueCount: 0,
        overdueAmount: 0,
        paymentStatus: 'NO_PLAN',
      },
    });
  } catch (error) {
    console.error('POST /students error:', error);
    res.status(500).json({ error: 'Failed to create student' });
  }
});

router.put('/:id', async (req: Request, res: Response) => {
  if (!canManageStudents(req)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const tenantId = resolveTenantId(req);
    const id = String(req.params.id);
    const existing = await prisma.student.findFirst({ where: { id, tenantId } });
    if (!existing) return res.status(404).json({ error: 'Student not found' });

    const {
      studentCode,
      biometricEnrollId,
      fullName,
      classId,
      guardianName,
      guardianPhone,
      secondaryPhone,
      address,
      status,
      notes,
      routeId,
      stopId,
      usbTemplateBase64,
      fingerIndex,
      cardNo,
      fpVersion,
      autoSyncBiometrics,
    } = req.body || {};

    const cleanBiometricEnrollId =
      biometricEnrollId === undefined
        ? undefined
        : typeof biometricEnrollId === 'string' && biometricEnrollId.trim() !== ''
          ? biometricEnrollId.trim()
          : null;

    if (cleanBiometricEnrollId) {
      const avail = await checkGlobalEnrollIdAvailable(cleanBiometricEnrollId, { studentId: id });
      if ('conflictType' in avail) {
        return res.status(409).json({
          error: `ئەم Enroll ID=${cleanBiometricEnrollId} پێشتر بۆ ${avail.conflictType === 'STUDENT' ? 'خوێندکار' : 'کارمەند'} (${avail.conflictName}) بەکارهێنراوە.`,
          code: 'DUPLICATE_ENROLL_ID',
        });
      }
    }

    if (classId !== undefined) {
      const cls = await prisma.schoolClass.findFirst({ where: { id: String(classId), tenantId } });
      if (!cls) return res.status(400).json({ error: 'پۆلی دیاریکراو نەدۆزرایەوە' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const student = await tx.student.update({
        where: { id },
        data: {
          ...(studentCode !== undefined && {
            studentCode: studentCode ? String(studentCode).trim() : null,
          }),
          ...(cleanBiometricEnrollId !== undefined && {
            biometricEnrollId: cleanBiometricEnrollId,
          }),
          ...(fullName !== undefined && { fullName: String(fullName).trim() }),
          ...(classId !== undefined && { classId: String(classId) }),
          ...(guardianName !== undefined && { guardianName: String(guardianName).trim() }),
          ...(guardianPhone !== undefined && { guardianPhone: String(guardianPhone).trim() }),
          ...(secondaryPhone !== undefined && {
            secondaryPhone: secondaryPhone ? String(secondaryPhone).trim() : null,
          }),
          ...(address !== undefined && { address: address ? String(address).trim() : null }),
          ...(status !== undefined && { status: parseStudentStatus(status) }),
          ...(notes !== undefined && { notes: notes ? String(notes).trim() : null }),
        },
      });

      await syncTransportPassenger(tx, student, routeId, stopId);

      return tx.student.findUnique({
        where: { id: student.id },
        include: {
          schoolClass: { select: { id: true, name: true, section: true, academicYear: true } },
          transportPassenger: {
            include: {
              route: { select: { id: true, name: true, code: true } },
              stop: { select: { id: true, name: true, scheduledTime: true } },
            },
          },
          installments: { select: { amount: true, paidAmount: true, dueDate: true } },
        },
      });
    });

    const todayStart = baghdadDayStart(new Date());
    const { installments = [], ...rest } = updated!;

    if (
      rest.biometricEnrollId &&
      ((typeof usbTemplateBase64 === 'string' && usbTemplateBase64.trim() !== '') ||
        (typeof cardNo === 'string' && cardNo.trim() !== ''))
    ) {
      try {
        await upsertUsbTemplateAndSync({
          enrollId: rest.biometricEnrollId,
          studentId: rest.id,
          displayName: rest.fullName,
          templateBase64: usbTemplateBase64,
          fingerIndex,
          version: fpVersion || '10.0',
          cardNo,
          autoSync: autoSyncBiometrics !== false,
          createdByUserId: req.user?.id ?? null,
        });
      } catch (syncErr) {
        console.warn('[PUT /students/:id] Biometric sync skipped:', syncErr);
      }
    }

    res.json({
      ...rest,
      feeSummary: computeFeeSummary(installments, todayStart),
    });
  } catch (error) {
    console.error('PUT /students/:id error:', error);
    res.status(500).json({ error: 'Failed to update student' });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  if (!canManageStudents(req)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const tenantId = resolveTenantId(req);
    const id = String(req.params.id);
    const existing = await prisma.student.findFirst({ where: { id, tenantId } });
    if (!existing) return res.status(404).json({ error: 'Student not found' });

    await prisma.$transaction(async (tx) => {
      await tx.studentPassenger.deleteMany({ where: { studentId: id } });
      await tx.student.delete({ where: { id } });
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /students/:id error:', error);
    res.status(500).json({ error: 'Failed to delete student' });
  }
});

export default router;
