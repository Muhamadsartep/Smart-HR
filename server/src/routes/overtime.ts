import { Router, Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../prisma.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';
import { baghdadDateKey, resolveEffectivePayrollCycle } from '../businessLogic.js';
import { isStrictAdmin, isHrManager, isDeptHead } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';
import { auditMiddleware } from '../middleware/audit.js';

const router = Router();
router.use(auditMiddleware('OvertimeRequest'));

function isHrOrAdmin(req: Request): boolean {
  return isStrictAdmin(req) || isHrManager(req);
}

function baghdadYmd(d = new Date()) {
  const [year, month, day] = baghdadDateKey(d).split('-').map(Number);
  return { year, month, day };
}

const createOvertimeSchema = z.object({
  employeeId: z.string().trim().min(1, 'employeeId is required').max(64),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  hours: z.coerce.number().min(0.25, 'hours must be at least 0.25').max(24, 'hours cannot exceed 24'),
  rateMultiplier: z.coerce.number().min(1.0).max(4.0).default(1.5),
  reason: z.string().max(500).optional().nullable(),
});

const rejectOvertimeSchema = z.object({
  rejectionNote: z.string().max(500).optional().nullable(),
});

// ── GET /api/overtime ────────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();

    const hrOrAdmin = isHrOrAdmin(req);
    const deptHead = isDeptHead(req);
    if (!hrOrAdmin && !deptHead) {
      return res.status(403).json({ error: 'تەنها بەڕێوەبەری بەش یان HR/Admin دەسەڵاتی بینینی ئەم پەڕەیەیان هەیە' });
    }

    const now = baghdadYmd();
    const monthParam = req.query.month ? parseInt(String(req.query.month), 10) : now.month;
    const yearParam = req.query.year ? parseInt(String(req.query.year), 10) : now.year;
    const statusParam = req.query.status ? String(req.query.status).toUpperCase() : '';
    const deptParam = req.query.departmentId ? String(req.query.departmentId) : '';
    const empParam = req.query.employeeId ? String(req.query.employeeId) : '';

    const allSettings = await prisma.attendanceSetting.findMany({});
    const primaryCycleSetting =
      allSettings.find((s) => s.payrollCycleMode === 'CUSTOM') || allSettings[0] || null;
    const cycle = resolveEffectivePayrollCycle(
      Number.isFinite(yearParam) ? yearParam : now.year,
      Number.isFinite(monthParam) ? monthParam : now.month,
      primaryCycleSetting,
    );

    const where: any = {
      date: { gte: cycle.queryStart, lte: cycle.queryEnd },
    };

    if (statusParam === 'PENDING' || statusParam === 'APPROVED' || statusParam === 'REJECTED') {
      where.status = statusParam;
    }
    if (empParam) {
      where.employeeId = empParam;
    }

    if (!hrOrAdmin && deptHead) {
      if (!req.user.departmentId) {
        return res.status(403).json({ error: 'هیچ بەشێک بۆ ئەم بەڕێوەبەرە دیاری نەکراوە' });
      }
      where.employee = { departmentId: req.user.departmentId };
    } else if (deptParam) {
      where.employee = { departmentId: deptParam };
    }

    const records = await prisma.overtimeRequest.findMany({
      where,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      include: {
        employee: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
            avatar: true,
            departmentId: true,
            department: { select: { id: true, name: true } },
          },
        },
        requestedBy: {
          select: { id: true, firstName: true, lastName: true },
        },
        approvedBy: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });

    // Summary stats across the full cycle (ignoring status filter so KPI cards stay accurate)
    const summaryWhere: any = {
      date: { gte: cycle.queryStart, lte: cycle.queryEnd },
      ...(where.employee ? { employee: where.employee } : {}),
    };
    const allCycleRows = await prisma.overtimeRequest.findMany({
      where: summaryWhere,
      select: { status: true, hours: true },
    });

    let pendingCount = 0;
    let approvedCount = 0;
    let totalApprovedHours = 0;
    let totalPendingHours = 0;
    for (const r of allCycleRows) {
      const h = Number(r.hours) || 0;
      if (r.status === 'PENDING') {
        pendingCount++;
        totalPendingHours += h;
      } else if (r.status === 'APPROVED') {
        approvedCount++;
        totalApprovedHours += h;
      }
    }

    res.json({
      records,
      summary: {
        pendingCount,
        approvedCount,
        totalApprovedHours: parseFloat(totalApprovedHours.toFixed(2)),
        totalPendingHours: parseFloat(totalPendingHours.toFixed(2)),
        totalHours: parseFloat((totalApprovedHours + totalPendingHours).toFixed(2)),
      },
      cycleConfig: {
        mode: cycle.mode,
        startDay: cycle.startDay,
        endDay: cycle.endDay,
        startKey: cycle.startKey,
        endKey: cycle.endKey,
      },
      permissions: {
        canApprove: hrOrAdmin,
        canCreate: hrOrAdmin || deptHead,
        departmentLockedId: !hrOrAdmin && deptHead ? req.user.departmentId || null : null,
      },
    });
  } catch (error) {
    console.error('GET /api/overtime error:', error);
    res.status(500).json({ error: 'هەڵەیەک ڕوویدا لە هێنانی داواکارییەکانی زیادەکاری' });
  }
});

// ── POST /api/overtime ───────────────────────────────────────────────────────
router.post('/', validate(createOvertimeSchema), async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();

    const hrOrAdmin = isHrOrAdmin(req);
    const deptHead = isDeptHead(req);
    if (!hrOrAdmin && !deptHead) {
      return res.status(403).json({ error: 'دەسەڵاتت نییە زیادەکاری تۆمار بکەیت' });
    }

    const { employeeId, date, hours, rateMultiplier, reason } = req.body;

    const employee = await prisma.employee.findFirst({
      where: { id: employeeId, isActive: true },
      select: { id: true, departmentId: true, firstName: true, lastName: true },
    });
    if (!employee) {
      return res.status(404).json({ error: 'کارمەند نەدۆزرایەوە' });
    }

    if (!hrOrAdmin && deptHead) {
      if (!req.user.departmentId || employee.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'تەنها دەتوانیت داواکاری بۆ کارمەندانی بەشەکەی خۆت بنێریت' });
      }
    }

    const targetDate = new Date(`${date}T00:00:00.000Z`);
    const isAutoApproved = hrOrAdmin;

    const created = await prisma.overtimeRequest.create({
      data: {
        employeeId: employee.id,
        date: targetDate,
        hours: Number(hours),
        rateMultiplier: Number(rateMultiplier) || 1.5,
        reason: reason ? String(reason).trim() : null,
        status: isAutoApproved ? 'APPROVED' : 'PENDING',
        requestedById: req.user.id,
        approvedById: isAutoApproved ? req.user.id : null,
        approvedAt: isAutoApproved ? new Date() : null,
      },
      include: {
        employee: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
            avatar: true,
            departmentId: true,
            department: { select: { id: true, name: true } },
          },
        },
        requestedBy: { select: { id: true, firstName: true, lastName: true } },
        approvedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('POST /api/overtime error:', error);
    res.status(500).json({ error: 'تۆمارکردنی زیادەکاری سەرکەوتوو نەبوو' });
  }
});

// ── PATCH /api/overtime/:id/approve ──────────────────────────────────────────
router.patch('/:id/approve', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    if (!isHrOrAdmin(req)) {
      return res.status(403).json({ error: 'تەنها HR یان Admin دەتوانن زیادەکاری پەسەند بکەن' });
    }

    const id = String(req.params.id);
    const existing = await prisma.overtimeRequest.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'داواکاری نەدۆزرایەوە' });

    const updated = await prisma.overtimeRequest.update({
      where: { id },
      data: {
        status: 'APPROVED',
        approvedById: req.user.id,
        approvedAt: new Date(),
        rejectionNote: null,
      },
      include: {
        employee: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
            avatar: true,
            departmentId: true,
            department: { select: { id: true, name: true } },
          },
        },
        requestedBy: { select: { id: true, firstName: true, lastName: true } },
        approvedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    res.json(updated);
  } catch (error) {
    console.error('PATCH /api/overtime/:id/approve error:', error);
    res.status(500).json({ error: 'پەسەندکردن سەرکەوتوو نەبوو' });
  }
});

// ── PATCH /api/overtime/:id/reject ───────────────────────────────────────────
router.patch('/:id/reject', validate(rejectOvertimeSchema), async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    if (!isHrOrAdmin(req)) {
      return res.status(403).json({ error: 'تەنها HR یان Admin دەتوانن زیادەکاری ڕەت بکەنەوە' });
    }

    const id = String(req.params.id);
    const existing = await prisma.overtimeRequest.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'داواکاری نەدۆزرایەوە' });

    const note = req.body.rejectionNote ? String(req.body.rejectionNote).trim() : null;
    const updated = await prisma.overtimeRequest.update({
      where: { id },
      data: {
        status: 'REJECTED',
        approvedById: req.user.id,
        approvedAt: new Date(),
        rejectionNote: note,
      },
      include: {
        employee: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
            avatar: true,
            departmentId: true,
            department: { select: { id: true, name: true } },
          },
        },
        requestedBy: { select: { id: true, firstName: true, lastName: true } },
        approvedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    res.json(updated);
  } catch (error) {
    console.error('PATCH /api/overtime/:id/reject error:', error);
    res.status(500).json({ error: 'ڕەتکردنەوە سەرکەوتوو نەبوو' });
  }
});

// ── DELETE /api/overtime/:id ─────────────────────────────────────────────────
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const hrOrAdmin = isHrOrAdmin(req);
    const deptHead = isDeptHead(req);
    if (!hrOrAdmin && !deptHead) {
      return res.status(403).json({ error: 'دەسەڵاتت نییە ئەم تۆمارە بسڕیتەوە' });
    }

    const id = String(req.params.id);
    const existing = await prisma.overtimeRequest.findUnique({
      where: { id },
      include: { employee: { select: { departmentId: true } } },
    });
    if (!existing) return res.status(404).json({ error: 'داواکاری نەدۆزرایەوە' });

    if (!hrOrAdmin) {
      if (existing.status !== 'PENDING') {
        return res.status(403).json({ error: 'تەنها دەتوانیت داواکاری چاوەڕوانەکان بسڕیتەوە' });
      }
      if (!req.user.departmentId || existing.employee.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'ناتوانیت داواکاری بەشی تر بسڕیتەوە' });
      }
    }

    await prisma.overtimeRequest.delete({ where: { id } });
    res.json({ success: true, id });
  } catch (error) {
    console.error('DELETE /api/overtime/:id error:', error);
    res.status(500).json({ error: 'سڕینەوە سەرکەوتوو نەبوو' });
  }
});

export default router;
