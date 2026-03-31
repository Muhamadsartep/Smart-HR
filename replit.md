# Hospital HR & Payroll ERP System

## Overview
Full-stack Hospital HR & Payroll ERP built with React + Vite + TypeScript (frontend) and Node.js + Express + Prisma ORM (backend), connected to Replit PostgreSQL.

## Architecture

### Frontend (port 5000)
- React 19 + Vite 6 + TypeScript
- MUI v7 + Tailwind CSS v4 + Recharts + Framer Motion
- React Router v7 for navigation
- Vite proxy: `/api` → `localhost:3001`

### Backend (port 3001)
- Node.js + Express 5 + TypeScript (tsx watch)
- Prisma v5 ORM → Replit PostgreSQL
- 5 entities: Employee, Department, Attendance, Leave, Payroll

## Running the Project
Two workflows must both be running:
1. **Start application** — `npm run dev` (Vite frontend on port 5000)
2. **Backend API** — `cd server && npm run dev` (Express on port 3001)

## Database
- Replit PostgreSQL via `DATABASE_URL` env var
- Prisma schema: `server/prisma/schema.prisma`
- Seed: `cd server && npm run seed`

## Business Logic (server/src/businessLogic.ts)
- **Day shift (8H)**: 08:00–20:00, NO break deduction
- **Night shift (10H)**: 20:00–06:00, 60-min break deducted
- **Grace period**: 10 minutes. Staff marked LATE if 11+ min after shift start
- **NO financial late penalties** per hospital policy
- **Payroll formula**: 
  - Gross = BaseSalary + OT(1.5×) + NightAllowance(15% of daily × nights) + HazardAllowance(10% if ICU/Emergency/Surgery/Pediatrics) + Other
  - Net = Gross − Tax(7%) − Insurance(5%) − Deductions

## Key Files
```
server/
  src/
    index.ts          — Express entry point (port 3001)
    businessLogic.ts  — Attendance & payroll calculation
    seed.ts           — Database seeder (8 employees, 8 departments)
    routes/
      employees.ts    — CRUD + search/filter
      departments.ts  — CRUD
      attendance.ts   — clock-in/out, stats/today, CRUD
      payroll.ts      — calculate, process-all, update-status
      leaves.ts       — CRUD, stats, status update
  prisma/
    schema.prisma     — Prisma schema for all 5 tables

src/
  services/api.ts         — Typed API client (all 5 entities)
  contexts/AuthContext.tsx — Auth with real DB employee IDs
  pages/
    StaffDirectory.tsx    — Live employee grid/list with search
    AddEmployee.tsx        — 4-step onboarding form → POST /api/employees
    Attendance.tsx         — Real-time attendance + clock-in modal
    Payroll.tsx            — Payroll roster + process-all slide-over
```

## Seeded Data
- 8 Departments: Cardiology, Emergency, Pediatrics, ICU, Surgery, Neurology, Pathology, Administration
- 8 Employees with roles: SUPER_ADMIN (Alex Rivera), HR_MANAGER (Sarah Jenkins), DEPT_HEAD (Dr. James Lee), STAFF (Mark Wilson + 4 others)
- Attendance records, Leave requests, and Payroll records pre-created

## Auth Users (match DB IDs)
| Role | Name | DB ID |
|------|------|-------|
| SUPER_ADMIN | Alex Rivera | cmnemnlw9000jqk4rb9g5to5u |
| HR_MANAGER | Sarah Jenkins | cmnemnlvc0009qk4rfb1fwtcz |
| DEPT_HEAD | Dr. James Lee | cmnemnlwf000lqk4r1n6ehelf |
| STAFF | Mark Wilson | cmnemnlvm000bqk4r7z79z9p8 |

## Pages Still Using Mock Data
- Dashboard.tsx — summary stats widgets
- Departments.tsx — department management
- LeaveDashboard.tsx / LeaveAnalytics.tsx — leave management
- PayrollAdjustments.tsx — manual payroll tweaks
- LeaveContext.tsx — leave state (not wired to API yet)
