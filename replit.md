# Hospital HR & Payroll ERP

A multi-tenant Hospital HR & ERP system built with React + Vite (frontend) and Express + Prisma (backend).

## Stack

- **Frontend**: React 19, Vite, Tailwind CSS, MUI, React Query, React Router
- **Backend**: Express 5, Prisma ORM, PostgreSQL (Replit built-in)
- **Auth**: JWT (httpOnly cookie) + optional 2FA (TOTP)

## How to Run

Both services must be running simultaneously:

- **Frontend** (`Start application` workflow): `npm run dev` — serves on port 5000
- **Backend** (`Backend API` workflow): `cd server && npm run dev` — serves on port 3001

The frontend proxies all `/api/*` requests to the backend.

## Environment Variables

All managed automatically by Replit:

| Variable | Source |
|---|---|
| `DATABASE_URL` | Replit built-in PostgreSQL (runtime-managed) |
| `JWT_SECRET` | Replit shared env var |
| `SESSION_SECRET` | Replit Secret |
| `PLATFORM_ADMIN_EMAILS` | Replit shared env var (admin@gmc.com) |

## Database

- **Provider**: Replit's built-in PostgreSQL
- **ORM**: Prisma (`server/prisma/schema.prisma`)
- **Migrations**: `cd server && npx prisma migrate deploy`
- **Seed**: `npm run seed` (creates initial tenant, roles, admin account)

## Default Login

After seeding:
- **Email**: `admin@admin.com`
- **Password**: `password`
- **Role**: Super Admin

> Change the password after first login.

## Key Modules

- Staff & Departments management
- Attendance & Shift scheduling
- Leave requests (multi-tier approval)
- Payroll & Bonuses
- Performance reviews
- Recruitment & Compliance
- System Backup & Restore (Super Admin only)

## Notes

- The `permissions` column was added to `Employee` after the initial migration; added manually via SQL when setting up on Replit.
- The `shell-quote` and `protobufjs` packages have npm overrides in `package.json` to pass Replit's security policy.
- No Gemini API key is configured — AI features in the app will be unavailable until `GEMINI_API_KEY` is added.

## User Preferences

(none yet)
