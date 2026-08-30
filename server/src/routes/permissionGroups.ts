import { Router, Request, Response } from 'express';
import { requirePermission } from '../middleware/auth.js';
import prisma from '../prisma.js';

const router = Router();

// Ensure all routes require 'action:roles:manage' permission (which SUPER_ADMIN automatically bypasses)
router.use(requirePermission('action:roles:manage'));

// GET /api/permission-groups - List all groups
router.get('/', async (req: Request, res: Response) => {
  try {
    const tenantId = (req.user as any).tenantId;
    const groups = await prisma.permissionGroup.findMany({
      where: { tenantId },
      include: { _count: { select: { employees: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(groups);
  } catch (error) {
    console.error('Fetch Permission Groups Error:', error);
    res.status(500).json({ error: 'Failed to fetch permission groups' });
  }
});

// GET /api/permission-groups/:id - Get a single group
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const tenantId = (req.user as any).tenantId;
    const group = await prisma.permissionGroup.findFirst({
      where: { id: req.params.id as string, tenantId },
      include: { employees: { select: { id: true, firstName: true, lastName: true, email: true } } }
    });
    if (!group) return res.status(404).json({ error: 'Group not found' });
    res.json(group);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch group' });
  }
});

// POST /api/permission-groups - Create a group
router.post('/', async (req: Request, res: Response) => {
  try {
    const tenantId = (req.user as any).tenantId;
    const { name, permissions } = req.body;
    
    if (!name || typeof name !== 'string') {
      return res.status(400).json({ error: 'Name is required' });
    }

    const group = await prisma.permissionGroup.create({
      data: {
        tenantId,
        name: name.trim(),
        permissions: permissions || {},
      },
    });
    res.status(201).json(group);
  } catch (error: any) {
    if (error.code === 'P2002') return res.status(400).json({ error: 'Group name already exists' });
    res.status(500).json({ error: 'Failed to create group' });
  }
});

// PUT /api/permission-groups/:id - Update a group
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const tenantId = (req.user as any).tenantId;
    const { name, permissions } = req.body;

    const group = await prisma.permissionGroup.update({
      where: { id: req.params.id as string, tenantId },
      data: {
        ...(name && { name: name.trim() }),
        ...(permissions && { permissions }),
      },
    });
    res.json(group);
  } catch (error: any) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Group not found' });
    if (error.code === 'P2002') return res.status(400).json({ error: 'Group name already exists' });
    res.status(500).json({ error: 'Failed to update group' });
  }
});

// DELETE /api/permission-groups/:id - Delete a group
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const tenantId = (req.user as any).tenantId;
    await prisma.permissionGroup.delete({
      where: { id: req.params.id as string, tenantId },
    });
    res.json({ success: true });
  } catch (error: any) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Group not found' });
    res.status(500).json({ error: 'Failed to delete group' });
  }
});

// POST /api/permission-groups/:id/assign - Assign group to employee
router.post('/:id/assign', async (req: Request, res: Response) => {
  try {
    const tenantId = (req.user as any).tenantId;
    const { employeeId } = req.body;

    if (!employeeId) return res.status(400).json({ error: 'employeeId is required' });

    const group = await prisma.permissionGroup.findFirst({
      where: { id: req.params.id as string, tenantId },
    });

    if (!group) return res.status(404).json({ error: 'Group not found' });

    // Update the employee
    const employee = await prisma.employee.update({
      where: { id: employeeId, tenantId },
      data: {
        permissionGroupId: group.id,
        customPermissions: group.permissions || {},
      },
      select: {
        id: true,
        permissionGroupId: true,
        customPermissions: true,
      }
    });

    res.json(employee);
  } catch (error: any) {
    console.error('Assign Group Error:', error);
    res.status(500).json({ error: 'Failed to assign group' });
  }
});

// POST /api/permission-groups/:id/assign-department - Assign group to department
router.post('/:id/assign-department', async (req: Request, res: Response) => {
  try {
    const tenantId = (req.user as any).tenantId;
    const { departmentId } = req.body;

    if (!departmentId) return res.status(400).json({ error: 'departmentId is required' });

    const group = await prisma.permissionGroup.findFirst({
      where: { id: req.params.id as string, tenantId },
    });

    if (!group) return res.status(404).json({ error: 'Group not found' });

    // Update all employees in the department
    const result = await prisma.employee.updateMany({
      where: { departmentId, tenantId },
      data: {
        permissionGroupId: group.id,
        customPermissions: group.permissions || {},
      },
    });

    res.json({ success: true, count: result.count });
  } catch (error: any) {
    console.error('Assign Group to Department Error:', error);
    res.status(500).json({ error: 'Failed to assign group to department' });
  }
});

export default router;
