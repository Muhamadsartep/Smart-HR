import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant';
import { requireAdmin } from '../middleware/rbac';

const router = Router();

// ── POST /api/shift-swaps ─────────────────────────────────────────────────────
router.post('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    // SECURITY: bind requesterId to the authenticated user — never trust client-supplied id.
    const requesterId = req.user.id;
    const { targetEmployeeId, requestedShiftId, targetShiftId, reason } = req.body;

    if (!targetEmployeeId || !requestedShiftId) {
      return res.status(400).json({ error: 'targetEmployeeId and requestedShiftId are required' });
    }

    const shift = await db.shift.findFirst({ where: { id: requestedShiftId } });
    if (!shift) return res.status(404).json({ error: 'Shift not found' });
    if (shift.employeeId !== requesterId) {
      return res.status(403).json({ error: 'This shift does not belong to you' });
    }

    const target = await db.employee.findFirst({ where: { id: targetEmployeeId } });
    if (!target) return res.status(404).json({ error: 'Target employee not found' });

    const swapRequest = await db.shiftSwap.create({
      data: {
        requesterId,
        targetEmployeeId,
        requestedShiftId,
        targetShiftId: targetShiftId || null,
        reason: reason || null,
        status: 'PENDING_COLLEAGUE',
      },
      include: {
        requester:      { select: { firstName: true, lastName: true, department: { select: { name: true } } } },
        targetEmployee: { select: { firstName: true, lastName: true } },
      },
    });

    res.status(201).json(swapRequest);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create shift swap request' });
  }
});

// ── GET /api/shift-swaps ──────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);

    // Admins/HR/Dept-heads see everything; regular staff see only their own inbox
    const isPrivileged =
      req.user.isTenantAdmin ||
      ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'DEPT_HEAD'].includes(req.user.roleName) ||
      req.user.permissions?.includes('shifts:view');

    const where = isPrivileged
      ? {}
      : {
          OR: [
            { requesterId:      req.user.id },
            { targetEmployeeId: req.user.id },
          ],
        };

    const swaps = await db.shiftSwap.findMany({
      where,
      include: {
        requester:      { select: { id: true, firstName: true, lastName: true, department: { select: { id: true, name: true } } } },
        targetEmployee: { select: { id: true, firstName: true, lastName: true, department: { select: { id: true, name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // ── Hydrate shift + template details (no FK relation in schema) ──
    const shiftIds = Array.from(new Set(
      swaps.flatMap(s => [s.requestedShiftId, s.targetShiftId]).filter((x): x is string => !!x)
    ));

    const shifts = shiftIds.length
      ? await db.shift.findMany({ where: { id: { in: shiftIds } } })
      : [];

    const templateNames = Array.from(new Set(shifts.map(s => s.type).filter(Boolean)));
    const templates = templateNames.length
      ? await db.shiftTemplate.findMany({ where: { name: { in: templateNames } } })
      : [];

    const templateByName = new Map(templates.map(t => [t.name, t]));
    const shiftById = new Map(
      shifts.map(s => [s.id, { ...s, template: templateByName.get(s.type) || null }])
    );

    const enriched = swaps.map(s => ({
      ...s,
      requestedShift: s.requestedShiftId ? shiftById.get(s.requestedShiftId) || null : null,
      targetShift:    s.targetShiftId    ? shiftById.get(s.targetShiftId)    || null : null,
    }));

    res.json(enriched);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch shift swap requests' });
  }
});

// ── PATCH /api/shift-swaps/:id/status ────────────────────────────────────────
// Flow: PENDING_COLLEAGUE → PENDING_DEPT_HEAD → PENDING_HR → APPROVED
// Any step can go → REJECTED
router.patch('/:id/status', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { id } = req.params;
    const { status, rejectionReason } = req.body;

    const validStatuses = ['PENDING_DEPT_HEAD', 'PENDING_HR', 'APPROVED', 'REJECTED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status value' });
    }

    const swap = await db.shiftSwap.findFirst({ where: { id } });
    if (!swap) return res.status(404).json({ error: 'Shift swap request not found' });

    const updated = await db.shiftSwap.update({
      where: { id },
      data: {
        status,
        rejectionReason: status === 'REJECTED' ? (rejectionReason || null) : null,
      },
      include: {
        requester:      { select: { id: true, firstName: true, lastName: true } },
        targetEmployee: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    // ── Critical: on APPROVED, physically swap the shifts ─────────
    if (status === 'APPROVED') {
      const { requestedShiftId, targetShiftId, requesterId, targetEmployeeId } = swap;

      if (requestedShiftId && targetShiftId) {
        // Swap employeeId on both shift records
        await db.shift.update({
          where: { id: requestedShiftId },
          data:  { employeeId: targetEmployeeId },
        });
        await db.shift.update({
          where: { id: targetShiftId },
          data:  { employeeId: requesterId },
        });
      } else if (requestedShiftId && !targetShiftId) {
        // One-sided: just re-assign the requester's shift to the target
        await db.shift.update({
          where: { id: requestedShiftId },
          data:  { employeeId: targetEmployeeId },
        });
      }
    }

    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update shift swap status' });
  }
});

export default router;
