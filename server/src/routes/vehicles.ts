import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requirePermissionOrAdmin } from '../middleware/rbac.js';

const router = Router();

// GET /api/vehicles - Fetch all vehicles with their current active assignment
router.get('/', requirePermissionOrAdmin('page:fleet'), async (req: Request, res: Response) => {
  try {
    const vehicles = await prisma.vehicle.findMany({
      where: { tenantId: req.user.tenantId },
      include: {
        assignments: {
          where: { checkInTime: null },
          include: {
            employee: {
              select: { id: true, firstName: true, lastName: true, employeeId: true }
            }
          },
          take: 1
        }
      },
      orderBy: { plateNumber: 'asc' }
    });

    res.json(vehicles);
  } catch (error) {
    console.error('GET /api/vehicles error:', error);
    res.status(500).json({ error: 'Failed to fetch vehicles' });
  }
});

// POST /api/vehicles - Create a new vehicle
router.post('/', requirePermissionOrAdmin('page:fleet'), async (req: Request, res: Response) => {
  try {
    const { plateNumber, model, year, status } = req.body;

    if (!plateNumber || !model) {
      return res.status(400).json({ error: 'Plate number and model are required' });
    }

    // Ensure plate number is unique per tenant
    const existing = await prisma.vehicle.findUnique({
      where: {
        tenantId_plateNumber: {
          tenantId: req.user.tenantId,
          plateNumber
        }
      }
    });

    if (existing) {
      return res.status(400).json({ error: 'A vehicle with this plate number already exists' });
    }

    const vehicle = await prisma.vehicle.create({
      data: {
        tenantId: req.user.tenantId,
        plateNumber,
        model,
        year: (year && !isNaN(parseInt(year.toString(), 10))) ? parseInt(year.toString(), 10) : null,
        status: status || 'AVAILABLE'
      }
    });

    res.status(201).json(vehicle);
  } catch (error) {
    console.error('POST /api/vehicles error:', error);
    res.status(500).json({ error: 'Failed to create vehicle' });
  }
});

// POST /api/vehicles/assign - Assign a vehicle to an employee
router.post('/assign', requirePermissionOrAdmin('page:fleet'), async (req: Request, res: Response) => {
  try {
    const { vehicleId, employeeId, shiftType, startMileage, notes } = req.body;

    if (!vehicleId || !employeeId || !shiftType || startMileage === undefined) {
      return res.status(400).json({ error: 'vehicleId, employeeId, shiftType, and startMileage are required' });
    }

    // Verify vehicle is available
    const vehicle = await prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId: req.user.tenantId }
    });

    if (!vehicle) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }

    if (vehicle.status !== 'AVAILABLE') {
      return res.status(400).json({ error: `Vehicle is not available. Current status: ${vehicle.status}` });
    }

    // Create assignment and update vehicle status in a transaction
    const [assignment, updatedVehicle] = await prisma.$transaction([
      prisma.vehicleAssignment.create({
        data: {
          tenantId: req.user.tenantId,
          vehicleId,
          employeeId,
          shiftType,
          startMileage: (startMileage !== undefined && !isNaN(parseInt(startMileage.toString(), 10))) ? parseInt(startMileage.toString(), 10) : 0,
          notes,
          checkOutTime: new Date()
        }
      }),
      prisma.vehicle.update({
        where: { id: vehicleId },
        data: { status: 'IN_USE' }
      })
    ]);

    res.status(201).json({ assignment, vehicle: updatedVehicle });
  } catch (error) {
    console.error('POST /api/vehicles/assign error:', error);
    res.status(500).json({ error: 'Failed to assign vehicle' });
  }
});

// POST /api/vehicles/return - Return a vehicle
router.post('/return', requirePermissionOrAdmin('page:fleet'), async (req: Request, res: Response) => {
  try {
    const { assignmentId, endMileage, notes } = req.body;

    if (!assignmentId || endMileage === undefined) {
      return res.status(400).json({ error: 'assignmentId and endMileage are required' });
    }

    const assignment = await prisma.vehicleAssignment.findFirst({
      where: { id: assignmentId, tenantId: req.user.tenantId }
    });

    if (!assignment) {
      return res.status(404).json({ error: 'Assignment not found' });
    }

    if (assignment.checkInTime) {
      return res.status(400).json({ error: 'Vehicle has already been returned' });
    }

    const endMil = (endMileage !== undefined && !isNaN(parseInt(endMileage.toString(), 10))) ? parseInt(endMileage.toString(), 10) : 0;
    if (endMil < assignment.startMileage) {
      return res.status(400).json({ error: 'End mileage cannot be less than start mileage' });
    }

    // Update assignment and vehicle status in a transaction
    const [updatedAssignment, updatedVehicle] = await prisma.$transaction([
      prisma.vehicleAssignment.update({
        where: { id: assignmentId },
        data: {
          checkInTime: new Date(),
          endMileage: endMil,
          notes: notes ? `${assignment.notes ? assignment.notes + '\n' : ''}${notes}` : assignment.notes
        }
      }),
      prisma.vehicle.update({
        where: { id: assignment.vehicleId },
        data: { status: 'AVAILABLE' }
      })
    ]);

    res.json({ assignment: updatedAssignment, vehicle: updatedVehicle });
  } catch (error) {
    console.error('POST /api/vehicles/return error:', error);
    res.status(500).json({ error: 'Failed to return vehicle' });
  }
});

// POST /api/vehicles/expense - Add an expense to a vehicle
router.post('/expense', requirePermissionOrAdmin('page:fleet'), async (req: Request, res: Response) => {
  try {
    const { vehicleId, expenseType, amount, date, description } = req.body;

    if (!vehicleId || !expenseType || amount === undefined || !date) {
      return res.status(400).json({ error: 'vehicleId, expenseType, amount, and date are required' });
    }

    const expense = await prisma.vehicleExpense.create({
      data: {
        tenantId: req.user.tenantId,
        vehicleId,
        expenseType,
        amount: parseFloat(amount.toString()),
        date: new Date(date),
        description
      }
    });

    res.status(201).json(expense);
  } catch (error) {
    console.error('POST /api/vehicles/expense error:', error);
    res.status(500).json({ error: 'Failed to log expense' });
  }
});

export default router;
