import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requirePermissionOrAdmin, requireRole } from '../middleware/rbac.js';

const router = Router();

// ── POST /api/shift-swaps ─────────────────────────────────────────────────────
router.post('/', async (req: Request, res: Response) => {
  try {
    // SECURITY: bind requesterId to the authenticated user — never trust client-supplied id.
    const requesterId = req.user.id;
    const { targetEmployeeId, requestedShiftId, targetShiftId, reason } = req.body;

    if (!targetEmployeeId || !requestedShiftId) {
      return res.status(400).json({ error: 'targetEmployeeId and requestedShiftId are required' });
    }

    const shift = await prisma.shift.findFirst({ where: { id: requestedShiftId, tenantId: req.user.tenantId } });
    if (!shift) return res.status(404).json({ error: 'Shift not found' });
    if (shift.employeeId !== requesterId) {
      return res.status(403).json({ error: 'This shift does not belong to you' });
    }

    const target = await prisma.employee.findFirst({ where: { id: targetEmployeeId, tenantId: req.user.tenantId } });
    if (!target) return res.status(404).json({ error: 'Target employee not found' });

    if (targetShiftId) {
      const targetShift = await prisma.shift.findFirst({ where: { id: targetShiftId, tenantId: req.user.tenantId } });
      if (!targetShift) return res.status(404).json({ error: 'Target shift not found' });
      if (targetShift.employeeId !== targetEmployeeId) {
        return res.status(403).json({ error: 'The target shift does not belong to the target employee' });
      }
    }

    const conflictingShifts = [requestedShiftId];
    if (targetShiftId) conflictingShifts.push(targetShiftId);

    const existingSwap = await prisma.shiftSwap.findFirst({
      where: {
        tenantId: req.user.tenantId,
        status: { in: ['PENDING_COLLEAGUE', 'PENDING_DEPT_HEAD', 'PENDING_HR'] },
        OR: [
          { requestedShiftId: { in: conflictingShifts } },
          { targetShiftId: { in: conflictingShifts } }
        ]
      }
    });
    if (existingSwap) {
      return res.status(409).json({ error: 'One or more shifts are already part of a pending swap request.' });
    }

    const swapRequest = await prisma.shiftSwap.create({
      data: {
        tenantId: req.user.tenantId,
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

    // Admins/HR/Dept-heads see everything; regular staff see only their own inbox
    const isPrivileged =
      req.user.isTenantAdmin ||
      ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'DEPT_HEAD'].includes(req.user.roleName) ||
      req.user.permissions?.includes('shifts:view');

    const where: any = isPrivileged
      ? { tenantId: req.user.tenantId }
      : {
          tenantId: req.user.tenantId,
          OR: [
            { requesterId:      req.user.id },
            { targetEmployeeId: req.user.id },
          ],
        };

    const swaps = await prisma.shiftSwap.findMany({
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
      ? await prisma.shift.findMany({ where: { id: { in: shiftIds }, tenantId: req.user.tenantId } })
      : [];

    const templateNames = Array.from(new Set(shifts.map(s => s.type).filter(Boolean)));
    const templates = templateNames.length
      ? await prisma.shiftTemplate.findMany({ where: { name: { in: templateNames }, tenantId: req.user.tenantId } })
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
// Strict approval ladder:
//   PENDING_COLLEAGUE → PENDING_DEPT_HEAD → PENDING_HR → APPROVED
// Any non-terminal step may transition to REJECTED. No backward / skipping
// transitions are allowed: an admin cannot jump straight from
// PENDING_COLLEAGUE to APPROVED, which would silently bypass dept-head and
// HR review.
//
// On the FINAL APPROVED transition we physically swap the shift ownership.
// All writes (status update + both shift reassignments) run inside a single
// `prisma.$transaction` so a server crash mid-request can NEVER leave the
// system in a half-swapped state (e.g. swap APPROVED but only one shift
// reassigned, or one shift reassigned without the swap row updated).
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  PENDING_COLLEAGUE: ['PENDING_DEPT_HEAD', 'REJECTED'],
  PENDING_DEPT_HEAD: ['PENDING_HR',        'REJECTED'],
  PENDING_HR:        ['APPROVED',          'REJECTED'],
  // Terminal states — no further transitions.
  APPROVED:          [],
  REJECTED:          [],
};

// ── PATCH /api/shift-swaps/:id/respond-colleague ─────────────────────────────
// Self-service endpoint for the TARGET employee of a swap to accept or
// reject the request from their own dashboard. Deliberately NOT gated by
// `requirePermissionOrAdmin('page:shift-swaps')` — the target colleague is an ordinary staff member.
//
// Strict authorization:
//   - The authenticated user must be `swap.targetEmployeeId`.
//   - The swap must currently be in `PENDING_COLLEAGUE` (so this endpoint
//     cannot be abused to override a later-tier decision).
// Body: { action: 'ACCEPT' | 'REJECT', rejectionReason? }.
router.patch('/:id/respond-colleague', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const action          = (req.body?.action || '').toString().toUpperCase();
    const rejectionReason = req.body?.rejectionReason;

    if (action !== 'ACCEPT' && action !== 'REJECT') {
      return res.status(400).json({ error: 'action must be ACCEPT or REJECT' });
    }

    const swap = await prisma.shiftSwap.findFirst({ where: { id: String(id), tenantId: req.user.tenantId } });
    if (!swap) return res.status(404).json({ error: 'Shift swap request not found' });

    if (swap.targetEmployeeId !== req.user.id) {
      return res.status(403).json({ error: 'Only the targeted colleague can respond to this request' });
    }
    if (swap.status !== 'PENDING_COLLEAGUE') {
      return res.status(409).json({
        error: `This request is no longer awaiting your response (current status: ${swap.status})`,
      });
    }

    const nextStatus = action === 'ACCEPT' ? 'PENDING_DEPT_HEAD' : 'REJECTED';

    // Status-guarded write — if a concurrent request already moved the row
    // we abort with 409 instead of silently overwriting a later decision.
    const stamp = await prisma.shiftSwap.updateMany({
      where: { id: String(id), tenantId: req.user.tenantId, status: 'PENDING_COLLEAGUE', targetEmployeeId: req.user.id },
      data:  {
        status: nextStatus,
        rejectionReason: nextStatus === 'REJECTED' ? (rejectionReason || null) : null,
      },
    });
    if (stamp.count !== 1) {
      return res.status(409).json({
        error: 'This request was already updated by someone else. Please refresh.',
      });
    }

    const updated = await prisma.shiftSwap.findFirst({
      where: { id: String(id), tenantId: req.user.tenantId },
      include: {
        requester:      { select: { id: true, firstName: true, lastName: true } },
        targetEmployee: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to respond to shift swap request' });
  }
});

router.patch('/:id/status', requireRole(['HR_MANAGER', 'HR', 'DEPT_HEAD', 'DEPARTMENT_HEAD']), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, rejectionReason } = req.body;

    const validStatuses = ['PENDING_DEPT_HEAD', 'PENDING_HR', 'APPROVED', 'REJECTED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status value' });
    }

    const swap = await prisma.shiftSwap.findFirst({ where: { id: String(id), tenantId: req.user.tenantId } });
    if (!swap) return res.status(404).json({ error: 'Shift swap request not found' });

    if (swap.requesterId === req.user.id || swap.targetEmployeeId === req.user.id) {
      return res.status(403).json({ error: 'You cannot approve or reject your own shift swap request.' });
    }

    // ── Enforce the approval ladder ──────────────────────────────────────
    const allowed = ALLOWED_TRANSITIONS[swap.status] || [];
    if (!allowed.includes(status)) {
      return res.status(409).json({
        error: `Invalid transition: cannot move from ${swap.status} to ${status}`,
      });
    }

    // ── Final approval: status update + shift swap MUST be atomic ───────
    if (status === 'APPROVED') {
      const { requestedShiftId, targetShiftId, requesterId, targetEmployeeId, tenantId } = swap;

      const result = await prisma.$transaction(async (tx) => {
        // a) Mark the swap as approved — but ONLY if it is still in
        // PENDING_HR. Using updateMany lets us assert the precondition
        // atomically inside the tx; if a concurrent request already moved
        // the row (race), affectedCount=0 and we abort by throwing, which
        // rolls back the transaction.
        const stamp = await tx.shiftSwap.updateMany({
          where: { id: String(id), tenantId: req.user.tenantId, status: 'PENDING_HR' },
          data:  { status: 'APPROVED', rejectionReason: null },
        });
        if (stamp.count !== 1) {
          throw new Error('STALE_SWAP_STATE');
        }

        // b) Verify shift ownership before swapping
        const rShift = await tx.shift.findFirst({ where: { id: requestedShiftId, tenantId } });
        if (!rShift || rShift.employeeId !== requesterId) {
          throw new Error('SHIFT_OWNERSHIP_CHANGED');
        }

        if (targetShiftId) {
          const tShift = await tx.shift.findFirst({ where: { id: targetShiftId, tenantId } });
          if (!tShift || tShift.employeeId !== targetEmployeeId) {
            throw new Error('SHIFT_OWNERSHIP_CHANGED');
          }
        }

        // c) Auto-Cancel any other pending swaps for these shifts
        const conflictingShifts = [requestedShiftId];
        if (targetShiftId) conflictingShifts.push(targetShiftId);

        await tx.shiftSwap.updateMany({
          where: {
            tenantId,
            id: { not: String(id) },
            status: { in: ['PENDING_COLLEAGUE', 'PENDING_DEPT_HEAD', 'PENDING_HR'] },
            OR: [
              { requestedShiftId: { in: conflictingShifts } },
              { targetShiftId: { in: conflictingShifts } }
            ]
          },
          data: {
            status: 'REJECTED',
            rejectionReason: 'Auto-cancelled because a conflicting swap was approved.'
          }
        });

        // d) Physically swap shift ownership.
        if (requestedShiftId && targetShiftId) {
          // We use a single SET-based UPDATE with a CASE expression instead
          // of two sequential `update()` calls to avoid unique constraint violations
          // (tenantId, employeeId, date) when both shifts share the same date.
          await tx.$executeRaw`
            UPDATE "Shift"
            SET "employeeId" = CASE
              WHEN id = ${requestedShiftId} THEN ${targetEmployeeId}::text
              WHEN id = ${targetShiftId}    THEN ${requesterId}::text
            END,
            "updatedAt" = NOW()
            WHERE id IN (${requestedShiftId}, ${targetShiftId})
              AND "tenantId" = ${tenantId}
          `;
        } else if (requestedShiftId && !targetShiftId) {
          // One-sided cover: the requester's shift transfers to the target.
          await tx.shift.updateMany({
            where: { id: requestedShiftId, tenantId: req.user.tenantId },
            data:  { employeeId: targetEmployeeId },
          });
        }

        return tx.shiftSwap.findFirst({
          where: { id: String(id), tenantId: req.user.tenantId },
          include: {
            requester:      { select: { id: true, firstName: true, lastName: true } },
            targetEmployee: { select: { id: true, firstName: true, lastName: true } },
          },
        });
      });

      return res.json(result);
    }

    // ── Non-final transitions (advance ladder or reject) ─────────────────
    await prisma.shiftSwap.updateMany({
      where: { id: String(id), tenantId: req.user.tenantId },
      data: {
        status,
        rejectionReason: status === 'REJECTED' ? (rejectionReason || null) : null,
      },
    });

    const updated = await prisma.shiftSwap.findFirst({
      where: { id: String(id), tenantId: req.user.tenantId },
      include: {
        requester:      { select: { id: true, firstName: true, lastName: true } },
        targetEmployee: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    res.json(updated);
  } catch (error: any) {
    if (error?.message === 'STALE_SWAP_STATE') {
      // Lost a race against a concurrent approver — the swap row is no
      // longer in PENDING_HR. Tell the caller to refetch.
      return res.status(409).json({
        error: 'This request was already updated by someone else. Please refresh.',
      });
    }
    if (error?.message === 'SHIFT_OWNERSHIP_CHANGED') {
      return res.status(409).json({
        error: 'Cannot complete swap: one or both shifts have been manually reassigned or deleted.',
      });
    }
    if (error?.code === 'P2002') {
      // Should not occur for two-sided swaps (we use a set-based UPDATE),
      // but a one-sided cover can still hit the (tenantId, employeeId,
      // date) unique index if the target is already scheduled that day.
      return res.status(409).json({
        error: 'Cannot complete swap: target employee is already scheduled on that date.',
      });
    }
    console.error(error);
    res.status(500).json({ error: 'Failed to update shift swap status' });
  }
});

export default router;
