# HR Management System (ERP)

## Overview
A comprehensive HR and Employee Resource Planning (ERP) web application built with React, Vite, TypeScript, Tailwind CSS, and Material UI. The app features multilingual support (Kurdish/English) and manages staff, attendance, payroll, leave, departments, and compliance.

## Architecture
- **Frontend**: React 19 + Vite 6 + TypeScript
- **Styling**: Tailwind CSS v4 + MUI (Material UI) v7
- **Routing**: React Router DOM v7
- **Charts**: Recharts
- **PDF Export**: jsPDF + jsPDF-autotable
- **QR Code**: html5-qrcode
- **AI Integration**: @google/genai (Gemini API)
- **Animations**: Framer Motion

## Project Structure
```
src/
  App.tsx          - Main app component with routing
  main.tsx         - Entry point
  index.css        - Global styles
  theme.ts         - MUI theme configuration
  types.ts         - TypeScript type definitions
  components/      - Reusable UI components
  pages/           - Page components (Dashboard, Staff, Attendance, Payroll, etc.)
  layouts/         - Layout components
  contexts/        - React context providers
  i18n/            - Internationalization (Kurdish/English)
  utils/           - Utility functions
```

## User Roles
1. **SUPER_ADMIN** - Full access to all system areas
2. **HR_MANAGER** - Manage staff, payroll, attendance, shifts
3. **DEPT_HEAD** - Manage own department staff, approve leaves, set schedules
4. **STAFF** - View own info (salary, attendance, leave requests)

## Key Features
- Dashboard with stats and daily attendance summary
- Staff management (directory, add employee)
- Attendance tracking with automation
- Leave management (requests, approvals, analytics)
- Payroll (monthly calculation, adjustments, payslips)
- Shift roster management
- Department management
- Compliance tracking (certifications, licenses)
- Access control by role
- Settings (language, theme dark/light)
- Staff portal (personal info, schedule, attendance, payroll, leave)

## Dev Setup
- Run: `npm run dev` (starts on port 5000)
- Build: `npm run build`
- The Vite dev server is configured for Replit's proxy environment

## Environment Variables
- `GEMINI_API_KEY` - Required for Gemini AI API features

## Deployment
- Configured as a static site deployment
- Build output: `dist/` directory
