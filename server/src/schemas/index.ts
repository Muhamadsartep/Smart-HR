import { z } from 'zod';

/* ── Auth ─────────────────────────────────────────────────────────────── */
export const loginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(3, 'Invalid identifier').max(254).optional(),
  email: z.string().trim().toLowerCase().min(3, 'Invalid identifier').max(254).optional(),
  phone: z.string().trim().toLowerCase().min(3, 'Invalid identifier').max(254).optional(),
  password: z.string().min(1, 'Password is required').max(200),
  tenantSlug: z.string().trim().max(100).optional().or(z.literal('')),
  rememberMe: z.union([z.boolean(), z.string().transform(v => v === 'true')]).optional() });

export const changePasswordSchema = z.object({
  employeeId: z.string().min(1),
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().max(200) });

/* ── Employees ────────────────────────────────────────────────────────── */
export const createEmployeeSchema = z.object({
  firstName:    z.string().trim().min(1).max(100),
  lastName:     z.string().trim().min(1).max(100),
  email:        z.string().trim().toLowerCase().email().max(254),
  phone:        z.string().trim().max(50).optional().nullable(),
  gender:       z.enum(['MALE', 'FEMALE', 'OTHER']).optional().nullable(),
  address:      z.string().trim().max(500).optional().nullable(),
  // Prisma uses `cuid()` for IDs, not `uuid()` — accept any non-empty string
  // and let the FK relation enforce existence at write time.
  roleId:       z.string().trim().min(1).max(64).optional(),
  role:         z.string().trim().max(50).optional(),
  jobTitle:     z.string().trim().min(1).max(150),
  employmentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']).optional(),
  status:       z.enum(['ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'TERMINATED', 'ARCHIVED']).optional(),
  departmentId: z.string().trim().min(1, 'Invalid departmentId').max(64),
  joiningDate:  z.string().min(1),
  baseSalary:   z.union([z.number(), z.string()]).optional().nullable(),
  licenseNumber:    z.string().trim().max(100).optional().nullable(),
  issuingAuthority: z.string().trim().max(150).optional().nullable(),
  licenseExpiryDate:z.string().optional().nullable(),
  employeeId:   z.string().trim().max(50).optional(),
  experience:   z.union([z.number(), z.string()]).optional().nullable(),
  annualLeaveBalance: z.union([z.number(), z.string()]).optional(),
  sickLeaveBalance:   z.union([z.number(), z.string()]).optional(),
  password:     z.string().max(200).optional(),
  // Employee.avatar is a real column (data URL or file URL) — accept it.
  avatar:       z.string().max(2_000_000).optional().nullable(),
  isAttendanceExempt: z.boolean().optional(),
  canDriveFleet: z.boolean().optional(),
  permissionGroupId: z.string().optional().nullable(),
  biometricEnrollId: z.string().trim().max(64).optional().nullable(),
  usbTemplateBase64: z.string().trim().max(50000).optional().nullable(),
  fingerIndex: z.union([z.number().int().min(0).max(9), z.string()]).optional(),
  cardNo: z.string().trim().max(64).optional().nullable(),
  fpVersion: z.string().trim().max(24).optional().nullable(),
  autoSyncBiometrics: z.boolean().optional(),
}).strict();

export const updateEmployeeSchema = createEmployeeSchema.partial().extend({
  email: z.string().trim().toLowerCase().email().max(254).optional() });

/* ── Payroll ──────────────────────────────────────────────────────────── */
export const calculatePayrollSchema = z.object({
  // Prisma uses `cuid()` for IDs, not `uuid()`
  employeeId:       z.string().trim().min(1, 'employeeId is required').max(64),
  month:            z.coerce.number().int().min(1).max(12),
  year:             z.coerce.number().int().min(2000).max(2100),
  overtimeHours:    z.coerce.number().min(0).max(744).optional(),
  nightShiftDays:   z.coerce.number().min(0).max(31).optional(),
  otherAllowances:  z.coerce.number().min(0).optional(),
  otherDeductions:  z.coerce.number().min(0).optional() });

export const processAllPayrollSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year:  z.coerce.number().int().min(2000).max(2100),
  cycleStartDay: z.coerce.number().int().min(1).max(31).optional(),
  cycleEndDay:   z.coerce.number().int().min(1).max(31).optional(),
  includeFridays: z.preprocess((v) => typeof v === 'string' ? (v === 'true' ? true : v === 'false' ? false : v) : v, z.boolean().optional()).optional() });

export const recalculatePayrollSchema = processAllPayrollSchema.extend({
  cycleStartDay: z.coerce.number().int().min(1).max(31).optional(),
  cycleEndDay:   z.coerce.number().int().min(1).max(31).optional(),
  includeFridays: z.preprocess((v) => typeof v === 'string' ? (v === 'true' ? true : v === 'false' ? false : v) : v, z.boolean().optional()).optional() });

export const updatePayrollStatusSchema = z.object({
  status: z.enum(['DRAFT', 'READY', 'PROCESSED', 'CANCELLED']) });

export const updatePayrollSchema = z.object({
  overtimeHours: z.coerce.number().min(0).max(744).optional(),
  nightShiftDays: z.coerce.number().min(0).max(31).optional(),
  otherAllowances: z.coerce.number().min(0).optional(),
  otherDeductions: z.coerce.number().min(0).optional(),
  notes: z.string().optional().nullable() });

/* ── Payroll Adjustments ──────────────────────────────────────────────── */
export const createBonusSchema = z.object({
  employeeId: z.string().min(1),
  amount: z.coerce.number().min(0),
  reason: z.string().min(1),
  date: z.union([z.string().min(1), z.date()]) });

export const createDeductionSchema = z.object({
  employeeId: z.string().min(1),
  name: z.string().min(1),
  amount: z.coerce.number().min(0),
  date: z.union([z.string().min(1), z.date()]) });

export const createSalaryIncreaseSchema = z.object({
  employeeId: z.string().min(1),
  oldSalary: z.coerce.number().min(0),
  newSalary: z.coerce.number().min(0),
  effectiveDate: z.union([z.string().min(1), z.date()]),
  reason: z.string().min(1) });

