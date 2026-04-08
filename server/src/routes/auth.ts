import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../prisma';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'hospital-hr-dev-secret-2024';
const JWT_EXPIRES_IN = '8h';

// POST /api/auth/login
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const employee = await prisma.employee.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: { department: { select: { id: true, name: true } } }
    });

    if (!employee) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (!employee.passwordHash) {
      return res.status(401).json({ error: 'Account not activated. Please contact HR to set your password.' });
    }

    const isValid = await bcrypt.compare(password, employee.passwordHash);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const payload = {
      sub: employee.id,
      email: employee.email,
      role: employee.role,
      name: `${employee.firstName} ${employee.lastName}`,
      departmentId: employee.departmentId,
      avatar: employee.avatar,
      annualLeaveBalance: employee.annualLeaveBalance,
      sickLeaveBalance: employee.sickLeaveBalance,
      allowedPages: employee.allowedPages ?? [],
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    res.json({
      token,
      user: {
        id: employee.id,
        email: employee.email,
        name: `${employee.firstName} ${employee.lastName}`,
        role: employee.role,
        departmentId: employee.departmentId,
        avatar: employee.avatar,
        annualLeaveBalance: employee.annualLeaveBalance,
        sickLeaveBalance: employee.sickLeaveBalance,
        allowedPages: employee.allowedPages ?? [],
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// POST /api/auth/refresh  (optional — client can re-login; included for completeness)
router.post('/refresh', async (req: Request, res: Response) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Token required' });

    const decoded = jwt.verify(token, JWT_SECRET) as any;

    const employee = await prisma.employee.findUnique({ where: { id: decoded.sub } });
    if (!employee) return res.status(401).json({ error: 'User not found' });

    const newToken = jwt.sign({
      sub: employee.id,
      email: employee.email,
      role: employee.role,
      name: `${employee.firstName} ${employee.lastName}`,
      departmentId: employee.departmentId,
      avatar: employee.avatar,
      annualLeaveBalance: employee.annualLeaveBalance,
      sickLeaveBalance: employee.sickLeaveBalance,
      allowedPages: employee.allowedPages ?? [],
    }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    res.json({ token: newToken });
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
});

export default router;
