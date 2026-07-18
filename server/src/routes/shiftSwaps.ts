import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';
import { requireAdmin, requireRole } from '../middleware/rbac.js';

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
      } as any,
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
// `requireAdmin` — the target colleague is an ordinary staff member.
//
// Strict authorization:
//   - The authenticated user must be `swap.targetEmployeeId`.
//   - The swap must currently be in `PENDING_COLLEAGUE` (so this endpoint
//     cannot be abused to override a later-tier decision).
// Body: { action: 'ACCEPT' | 'REJECT', rejectionReason? }.
router.patch('/:id/respond-colleague', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { id } = req.params;
    const action          = (req.body?.action || '').toString().toUpperCase();
    const rejectionReason = req.body?.rejectionReason;

    if (action !== 'ACCEPT' && action !== 'REJECT') {
      return res.status(400).json({ error: 'action must be ACCEPT or REJECT' });
    }

    const swap = await db.shiftSwap.findFirst({ where: { id: String(id) } });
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
    const stamp = await db.shiftSwap.updateMany({
      where: { id: String(id), status: 'PENDING_COLLEAGUE', targetEmployeeId: req.user.id },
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

    const updated = await db.shiftSwap.findFirst({
      where: { id: String(id) },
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
    const db = createTenantPrisma(req.user.tenantId);
    const { id } = req.params;
    const { status, rejectionReason } = req.body;

    const validStatuses = ['PENDING_DEPT_HEAD', 'PENDING_HR', 'APPROVED', 'REJECTED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status value' });
    }

    const swap = await db.shiftSwap.findFirst({ where: { id: String(id) } });
    if (!swap) return res.status(404).json({ error: 'Shift swap request not found' });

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

      const result = await db.$transaction(async (tx) => {
        // a) Mark the swap as approved — but ONLY if it is still in
        // PENDING_HR. Using updateMany lets us assert the precondition
        // atomically inside the tx; if a concurrent request already moved
        // the row (race), affectedCount=0 and we abort by throwing, which
        // rolls back the transaction.
        const stamp = await tx.shiftSwap.updateMany({
          where: { id: String(id), status: 'PENDING_HR' },
          data:  { status: 'APPROVED', rejectionReason: null },
        });
        if (stamp.count !== 1) {
          throw new Error('STALE_SWAP_STATE');
        }

        // b) + c) Physically swap shift ownership.
        //
        // We use a single SET-based UPDATE with a CASE expression instead
        // of two sequential `update()` calls. The (tenantId, employeeId,
        // date) unique index is non-deferrable, so two row-by-row updates
        // would fire P2002 mid-statement when both shifts share the same
        // date (a perfectly valid same-day Morning↔Night swap). Postgres
        // checks unique constraints at end-of-statement, so a single
        // multi-row UPDATE swaps both rows atomically without conflict.
        if (requestedShiftId && targetShiftId) {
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
          await tx.shift.update({
            where: { id: requestedShiftId },
            data:  { employeeId: targetEmployeeId },
          });
        }

        return tx.shiftSwap.findFirst({
          where: { id: String(id) },
          include: {
            requester:      { select: { id: true, firstName: true, lastName: true } },
            targetEmployee: { select: { id: true, firstName: true, lastName: true } },
          },
        });
      });

      return res.json(result);
    }

    // ── Non-final transitions (advance ladder or reject) ─────────────────
    const updated = await db.shiftSwap.update({
      where: { id: String(id) },
      data: {
        status,
        rejectionReason: status === 'REJECTED' ? (rejectionReason || null) : null,
      },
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
