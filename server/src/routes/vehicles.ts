import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requirePermissionOrAdmin, isStrictAdmin } from '../middleware/rbac.js';

const router = Router();

// GET /api/vehicles - Fetch all vehicles with their current active assignment
router.get('/', requirePermissionOrAdmin('page:fleet'), async (req: Request, res: Response) => {
  try {
    const vehicles = await prisma.vehicle.findMany({
      where: {  },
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

// GET /api/vehicles/scan/:qrToken - Fetch vehicle by QR token
router.get('/scan/:qrToken', async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    
    const isFleetAdmin = isStrictAdmin(req) || user.permissions?.includes('page:fleet');
    if (!user.canDriveFleet && !isFleetAdmin) {
      return res.status(403).json({ error: 'ببورە، تۆ مۆڵەتی لێخوڕینی ئۆتۆمبێلت نییە (No Permission)' });
    }

    const qrToken = req.params.qrToken as string;
    
    if (!qrToken) {
      return res.status(400).json({ error: 'QR token is required' });
    }

    const vehicle = await prisma.vehicle.findUnique({
      where: { qrToken },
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
      }
    });

    if (!vehicle) {
      return res.status(404).json({ error: 'Vehicle not found for this QR code' });
    }

    res.json(vehicle);
  } catch (error) {
    console.error('GET /api/vehicles/scan error:', error);
    res.status(500).json({ error: 'Failed to scan vehicle' });
  }
});

// GET /api/vehicles/locations - Fetch live locations of active vehicles
router.get('/locations', requirePermissionOrAdmin('page:fleet'), async (req: Request, res: Response) => {
  try {
    const vehicles = await prisma.vehicle.findMany({
      where: { status: 'IN_USE' },
      select: {
        id: true,
        plateNumber: true,
        model: true,
        currentLatitude: true,
        currentLongitude: true,
        lastLocationUpdate: true,
        assignments: {
          where: { checkInTime: null },
          include: {
            employee: {
              select: { id: true, firstName: true, lastName: true }
            }
          },
          take: 1
        }
      }
    });
    res.json(vehicles);
  } catch (error) {
    console.error('GET /api/vehicles/locations error:', error);
    res.status(500).json({ error: 'Failed to fetch vehicle locations' });
  }
});

// POST /api/vehicles/location - Update vehicle live location
router.post('/location', async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    
    const isFleetAdmin = isStrictAdmin(req) || user.permissions?.includes('page:fleet');
    if (!user.canDriveFleet && !isFleetAdmin) {
      return res.status(403).json({ error: 'دەسەڵاتت نییە بۆ ئەم کارە (No Permission)' });
    }

    const { vehicleId, latitude, longitude } = req.body;

    if (typeof vehicleId !== 'string' || !vehicleId.trim() || latitude == null || longitude == null) {
      return res.status(400).json({ error: 'vehicleId, latitude, and longitude are required' });
    }

    const lat = typeof latitude === 'boolean' ? NaN : Number(latitude);
    const lon = typeof longitude === 'boolean' ? NaN : Number(longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      return res.status(400).json({ error: 'Invalid latitude (-90..90) or longitude (-180..180)' });
    }

    const activeAssignment = await prisma.vehicleAssignment.findFirst({
      where: {
        vehicleId: vehicleId.trim(),
        employeeId: user.id,
        checkInTime: null,
      },
      select: { id: true },
    });
    if (!activeAssignment) {
      return res.status(403).json({ error: 'Forbidden: you do not hold an open assignment for this vehicle' });
    }

    await prisma.vehicle.update({
      where: { id: vehicleId.trim() },
      data: {
        currentLatitude: lat,
        currentLongitude: lon,
        lastLocationUpdate: new Date()
      }
    });

    res.json({ success: true });
  } catch (error) {
    console.error('POST /api/vehicles/location error:', error);
    res.status(500).json({ error: 'Failed to update vehicle location' });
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
        plateNumber
      }
    });

    if (existing) {
      return res.status(400).json({ error: 'A vehicle with this plate number already exists' });
    }

    const vehicle = await prisma.vehicle.create({
      data: {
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
router.post('/assign', async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    
    const isFleetAdmin = isStrictAdmin(req) || user.permissions?.includes('page:fleet');
    if (!user.canDriveFleet && !isFleetAdmin) {
      return res.status(403).json({ error: 'دەسەڵاتت نییە بۆ ئەم کارە (No Permission)' });
    }

    let { vehicleId, employeeId, shiftType, startMileage, notes } = req.body;

    // Force employee checkout to self unless admin
    if (!isFleetAdmin) {
      employeeId = user.id;
    }

    if (!vehicleId || !employeeId || !shiftType || startMileage === undefined) {
      return res.status(400).json({ error: 'vehicleId, employeeId, shiftType, and startMileage are required' });
    }

    // Verify vehicle is available
    const vehicle = await prisma.vehicle.findFirst({
      where: { id: vehicleId }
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
router.post('/return', async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    
    const isFleetAdmin = isStrictAdmin(req) || user.permissions?.includes('page:fleet');
    if (!user.canDriveFleet && !isFleetAdmin) {
      return res.status(403).json({ error: 'دەسەڵاتت نییە بۆ ئەم کارە (No Permission)' });
    }

    const { assignmentId, endMileage, notes } = req.body;

    if (!assignmentId || endMileage === undefined) {
      return res.status(400).json({ error: 'assignmentId and endMileage are required' });
    }

    const assignment = await prisma.vehicleAssignment.findFirst({
      where: { id: assignmentId }
    });

    if (!assignment) {
      return res.status(404).json({ error: 'Assignment not found' });
    }

    // Ensure regular employees can only return their own assigned vehicles
    if (!isFleetAdmin && assignment.employeeId !== user.id) {
      return res.status(403).json({ error: 'دەسەڵاتت نییە بۆ ئەم کارە (Not your assignment)' });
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

// GET /api/vehicles/:id - Fetch comprehensive vehicle details, assignments, and expenses
router.get('/:id', requirePermissionOrAdmin('page:fleet'), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);

    const vehicle = await prisma.vehicle.findUnique({
      where: { id },
      include: {
        assignments: {
          include: {
            employee: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                employeeId: true,
                department: { select: { name: true } }
              }
            }
          },
          orderBy: { checkOutTime: 'desc' }
        },
        expenses: {
          orderBy: { date: 'desc' }
        }
      }
    });

    if (!vehicle) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }

    // Correlate expenses with the driver who was assigned at that time
    const expensesWithDriver = (vehicle as any).expenses.map((exp: any) => {
      const expDate = new Date(exp.date);
      const expDay = new Date(expDate.getFullYear(), expDate.getMonth(), expDate.getDate()).getTime();

      const matchedAssignment = (vehicle as any).assignments.find((a: any) => {
        const outDate = new Date(a.checkOutTime);
        const outDay = new Date(outDate.getFullYear(), outDate.getMonth(), outDate.getDate()).getTime();
        if (expDay < outDay) return false;

        if (a.checkInTime) {
          const inDate = new Date(a.checkInTime);
          const inDay = new Date(inDate.getFullYear(), inDate.getMonth(), inDate.getDate()).getTime();
          return expDay <= inDay;
        }
        return true; // Still active assignment
      });

      return {
        ...exp,
        driver: matchedAssignment?.employee || null,
        shiftType: matchedAssignment?.shiftType || null
      };
    });

    res.json({
      ...vehicle,
      expenses: expensesWithDriver
    });
  } catch (error) {
    console.error('GET /api/vehicles/:id error:', error);
    res.status(500).json({ error: 'Failed to fetch vehicle details' });
  }
});

export default router;

