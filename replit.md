# Hospital HR & Payroll ERP System

## Overview
Full-stack Hospital HR & Payroll ERP built with React + Vite + TypeScript (frontend) and Node.js + Express + Prisma ORM (backend), connected to Replit PostgreSQL.

## UI/UX Overhaul (Latest)
- **Premium background**: `#F4F7FE` (soft off-white) with subtle radial gradient accents
- **Theme primary colors**: Vibrant accents in light mode — blue `#2563EB`, emerald `#059669`, violet `#7C3AED`, amber `#D97706`, rose `#E11D48` (previously all used dark `#0F172A`)
- **Sidebar**: Solid white `#FFFFFF` with RTL-aware shadow; pill-shaped active nav items with accent-color background; accent-colored icons + text for active state
- **Header**: Clean white floating bar (95% opacity + backdrop blur) with soft bottom border and shadow; accent-colored search focus ring; icon buttons with subtle gray hover
- **Cards**: Solid white `#FFFFFF` background (no glass), `border-radius: 20px`, ultra-soft shadow `0 10px 40px rgba(15,23,42,0.08)`
- **Tables**: `padding: 16px 24px`; header row `#F8FAFC`; row hover with subtle accent tint; no vertical borders; last row no bottom border; `MuiTableContainer` with 16px radius + border
- **Buttons**: Primary gradient using accent color with `box-shadow: 0 4px 14px ${accent}40`; `transform: translateY(-2px)` on hover
- **Inputs**: Soft `#F8FAFC` idle background; accent-colored 2px focus border with `0 0 0 3px ${accent}18` ring
- **Chips/Badges**: Full pill shape `borderRadius: 999`; semantic palette (success=green, warning=yellow, error=red, info=blue)
- **RTL Sidebar**: Uses CSS `direction: rtl` (set by LanguageContext) + `order` flex property to position sidebar on right for Kurdish

## Recent Features Added
- **Per-Employee Leave Balance**: `annualLeaveBalance Int @default(14)` + `sickLeaveBalance Int @default(7)` added to Employee schema; HR can set custom values per employee in Add Employee form (Step 2); values baked into JWT so no extra API call needed; LeaveManagement staff view shows two balance cards (مۆڵەتی ساڵانە / مۆڵەتی نەخۆشی) with remaining days, progress bar, and used/remaining caption; balance deducted by approved leave requests in the current calendar year
- **Leave Date Validation**: `todayStr` min constraint, `totalDays` inclusive useMemo, `dateError` guard, Submit button disabled on invalid dates; Kurdish error messages
- **Employee Archive/Offboarding**: `isActive` field on Employee; archive/restore endpoints; StaffDirectory with toggle between active/archived views, confirmation modal, ARCHIVED badge, role-gated to SUPER_ADMIN/HR_MANAGER
- **Performance Review Overhaul**: Department auto-fill based on selected employee, column filters (name search, dept dropdown, score range slider), exceptional performance bonus dialog
- **Recruitment ATS Dept Filter**: Department dropdown filter above Kanban board, filters candidates by `appliedDepartmentId`
- **Leave Analytics Employee Section**: Employee-specific leave analytics section at bottom of page — select employee → see year/month/week totals + leave breakdown by type + full history table
- **Departments "View Details"**: Clicking "View Details" on a department card now opens a modal showing staff count, code, created date, and capacity usage

## Architecture

### Frontend (port 5000)
- React 19 + Vite 6 + TypeScript
- MUI v7 + Tailwind CSS v4 + Recharts + Framer Motion
- React Router v7 for navigation
- Vite proxy: `/api` → `localhost:3001`

### Backend (port 3001)
- Node.js + Express 5 + TypeScript (tsx watch)
- Prisma v5 ORM → Replit PostgreSQL
- 13 entities: Employee, Department, Attendance, Leave, Payroll, Bonus, RecurringDeduction, SalaryIncrease, Document, Candidate, Shift, PerformanceReview, **Announcement**
- JWT Auth: bcryptjs + jsonwebtoken; 8h tokens stored in localStorage; decoded client-side

### Auth System
- `POST /api/auth/login` → verifies bcrypt hash, returns JWT + user object
- JWT payload: `{sub, email, role, name, departmentId, avatar, annualLeaveBalance, sickLeaveBalance}`
- Token key: `hospital_hr_token` in localStorage
- Demo accounts (set via `cd server && npx tsx src/setPasswords.ts`):
  - `admin@medicore.com` / `admin123` (SUPER_ADMIN)
  - `sarah.jenkins@hospital.org` / `hr123` (HR_MANAGER)
  - `james.lee@medicore.com` / `dept123` (DEPT_HEAD)
  - `mark.wilson@hospital.org` / `staff123` (STAFF)
- New employees created with hashed password (min 6 chars required in AddEmployee form)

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

## API Routes

| Method | Path | Description |
|--------|------|-------------|
| GET/POST/PUT/DELETE | `/api/employees` | Employee CRUD |
| GET/POST/PUT/DELETE | `/api/departments` | Department CRUD |
| GET/POST/PUT/DELETE | `/api/attendance` | Attendance CRUD + clock-in/out |
| POST | `/api/attendance/clock-in` | Clock in with shift type |
| POST | `/api/attendance/clock-out` | Clock out (calculates hours) |
| GET | `/api/attendance/stats/today` | Today's present/late/absent |
| GET/POST | `/api/payroll` | Payroll records |
| POST | `/api/payroll/calculate` | Calculate payroll for one employee |
| POST | `/api/payroll/process-all` | Bulk process all employees |
| PATCH | `/api/payroll/:id/status` | Update payroll status |
| GET/POST/DELETE | `/api/leaves` | Leave CRUD |
| PATCH | `/api/leaves/:id/status` | Approve/reject leave |
| GET | `/api/leaves/stats` | pending/approved/rejected counts |
| GET | `/api/leaves/analytics` | Monthly trends, dept breakdown, type pie |
| GET | `/api/leaves/balance/:employeeId` | Leave balance per employee |
| GET/POST/DELETE | `/api/adjustments/bonuses` | Bonus records per employee |
| GET/POST/DELETE | `/api/adjustments/deductions` | Recurring deductions per employee |
| PATCH | `/api/adjustments/deductions/:id/toggle` | Toggle deduction active/paused |
| GET/POST/DELETE | `/api/adjustments/salary-increases` | Salary increase history (transactional: also updates Employee.baseSalary) |
| GET/POST/PUT/DELETE | `/api/shifts` | Weekly shift assignments (upsert by employeeId+date) |
| GET/POST/PUT/DELETE | `/api/performance` | Performance reviews; GET /employee/:id |
| GET | `/api/reports/hr` | HR report: employees + departments + summary |
| GET | `/api/reports/payroll` | Payroll report for a given month/year |

## Key Files
```
server/
  src/
    index.ts                  — Express entry point (port 3001)
    businessLogic.ts          — Attendance & payroll calculation
    seed.ts                   — Database seeder (8 employees, 8 departments)
    routes/
      employees.ts            — CRUD + search/filter
      departments.ts          — CRUD
      attendance.ts           — clock-in/out, stats/today, CRUD
      payroll.ts              — calculate, process-all, update-status
      leaves.ts               — CRUD, stats, analytics, balance, status update
      payrollAdjustments.ts   — Bonus, RecurringDeduction, SalaryIncrease CRUD
  prisma/
    schema.prisma             — Prisma schema (8 models)

src/
  services/api.ts             — Typed API client (all entities + adjustmentsApi)
  contexts/
    AuthContext.tsx           — Auth with real DB employee IDs
    LeaveContext.tsx          — Real API-backed leave state (no mocks)
  pages/
    StaffDirectory.tsx        — Live employee grid/list with search
    AddEmployee.tsx           — 4-step onboarding form → POST /api/employees
    Attendance.tsx            — Real-time attendance + clock-in modal
    Payroll.tsx               — Payroll roster + process-all slide-over
    PayrollAdjustments.tsx    — Bonus/Deduction/SalaryIncrease CRUD + payroll history
    Departments.tsx           — Department management (fully wired)
    LeaveDashboard.tsx        — Live stats, trend charts, approve/reject
    LeaveAnalytics.tsx        — Year-selector + charts + filterable records table
    staff/LeaveManagement.tsx — Submit leave (staff) + approve/reject (admin)
```

## Seeded Data
- 8 Departments: Cardiology, Emergency, Pediatrics, ICU, Surgery, Neurology, Pathology, Administration
- 8 Employees with roles: SUPER_ADMIN (Alex Rivera), HR_MANAGER (Sarah Jenkins), DEPT_HEAD (Dr. James Lee), STAFF (Mark Wilson + 4 others)
- Attendance records, Leave requests (3 seeded), and Payroll records pre-created

## Auth Users (match DB IDs)
| Role | Name | DB ID |
|------|------|-------|
| SUPER_ADMIN | Alex Rivera | cmnemnlw9000jqk4rb9g5to5u |
| HR_MANAGER | Sarah Jenkins | cmnemnlvc0009qk4rfb1fwtcz |
| DEPT_HEAD | Dr. James Lee | cmnemnlwf000lqk4r1n6ehelf |
| STAFF | Mark Wilson | cmnemnlvm000bqk4r7z79z9p8 |

## New Features (Epic Drop)
- **Reports** (`/reports`) — HR + Payroll reports with PDF (jsPDF + autoTable) and Excel (xlsx) export
- **Shift Management** (`/shifts`) — Weekly grid: assign MORNING/EVENING/NIGHT/OFF per employee per day; persisted via /api/shifts
- **Organization Chart** (`/org-chart`) — Visual flexbox tree: Leadership → Departments → Staff; searchable, collapsible departments
- **Performance & Appraisals** (`/performance`) — Score 1-100 with slider; exceptional >90 triggers bonus popup; auto-creates bonus via /api/adjustments; full history table
- Client packages added: `jspdf`, `jspdf-autotable`, `xlsx`

## Pages Still Using Mock Data
- Dashboard.tsx — summary stats widgets and on-call roster
