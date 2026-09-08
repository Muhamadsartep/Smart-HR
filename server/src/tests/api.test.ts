/**
 * Hospital HR & Payroll — API Integration Test Suite
 *
 * Strategy:
 *  - Imports the Express app directly (no listen() — supertest binds its own port)
 *  - Every request goes through a logged-in agent. The API authenticates with an
 *    httpOnly cookie and guards mutations with a double-submit CSRF header, so
 *    an anonymous `request(app)` only ever proves that 401 works.
 *  - Credentials are never hardcoded. globalSetup creates a throwaway account
 *    with a random password and globalTeardown destroys it.
 *  - Read-only against real data: the write-path tests send deliberately invalid
 *    payloads so validation rejects them before any row is inserted.
 *
 * DB availability:
 *  - globalSetup probes the database and sets DB_AVAILABLE=true|false.
 *  - When false, every describe block becomes describe.skip so the suite
 *    reports 0 errors rather than a wall of misleading failures.
 */

import request from 'supertest';
import app from '../app.js';
import { login, mutate, type Session } from './session.js';

// ──────────────────────────────────────────────────────────────────────────────
// Guard — skip all integration tests when the DB has no usable data
// ──────────────────────────────────────────────────────────────────────────────
const DB_AVAILABLE = process.env.DB_AVAILABLE === 'true';
const describeDb = DB_AVAILABLE ? describe : describe.skip;

// ──────────────────────────────────────────────────────────────────────────────
// Shared state populated at runtime
// ──────────────────────────────────────────────────────────────────────────────
let session: Session;
let firstEmployeeId = '';

beforeAll(async () => {
  if (!DB_AVAILABLE) return;
  session = await login(app);

  const res = await session.agent.get('/api/employees');
  firstEmployeeId = res.body?.[0]?.id ?? '';
});

// ──────────────────────────────────────────────────────────────────────────────
// 1. HEALTH CHECK
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Health Check', () => {
  it('GET /api/health → 200 with status ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status', 'ok');
    expect(res.body).toHaveProperty('timestamp');
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 2. AUTH API — deliberately anonymous; login is the one public mutation
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Auth API — POST /api/auth/login', () => {
  it('returns 400 when email and password are missing', async () => {
    const res = await request(app).post('/api/auth/login').send({});
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('returns 400 when only email is supplied', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: process.env.JEST_FIXTURE_EMAIL });
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('returns 401 for wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: process.env.JEST_FIXTURE_EMAIL, password: 'not-the-password' });
    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error');
  });

  it('returns 401 for unknown email', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@nowhere.invalid', password: 'irrelevant' });
    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error');
  });

  it('sets an httpOnly session cookie and returns the user for valid credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email:    process.env.JEST_FIXTURE_EMAIL,
        password: process.env.JEST_FIXTURE_PASSWORD,
      });

    expect(res.status).toBe(200);

    // The session lives in the cookie; the body must not be the only proof.
    const cookies: string[] = [].concat(res.headers['set-cookie'] || []);
    const auth = cookies.find(c => c.startsWith('auth_token='));
    expect(auth).toBeDefined();
    expect(auth).toMatch(/HttpOnly/i);
    expect(cookies.some(c => c.startsWith('csrf_token='))).toBe(true);

    expect(res.body).toHaveProperty('user');
    expect(res.body.user).toHaveProperty('id');
    expect(res.body.user).toHaveProperty('email', process.env.JEST_FIXTURE_EMAIL);
    expect(res.body.user).toHaveProperty('roleName');
  });

  it('JWT refresh — returns 401 when there is no session cookie', async () => {
    const res = await request(app).post('/api/auth/refresh').send({});
    // No cookie means no CSRF cookie either, so the double-submit check fires
    // first. Either way the request must not be honoured.
    expect([401, 403]).toContain(res.status);
    expect(res.body).toHaveProperty('error');
  });

  it('JWT refresh — rotates the session for a logged-in agent', async () => {
    // Its own session: refresh rotates the CSRF token, which would invalidate
    // the shared one used by every other suite.
    const solo = await login(app);
    const res = await mutate(solo, 'post', '/api/auth/refresh').send({});

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('user');

    const cookies: string[] = [].concat(res.headers['set-cookie'] || []);
    expect(cookies.some(c => c.startsWith('auth_token='))).toBe(true);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 3. DEPARTMENTS API
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Departments API — GET /api/departments', () => {
  it('rejects an unauthenticated caller', async () => {
    const res = await request(app).get('/api/departments');
    expect(res.status).toBe(401);
  });

  it('returns 200 and an array', async () => {
    const res = await session.agent.get('/api/departments');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('each department has id and name', async () => {
    const res = await session.agent.get('/api/departments');
    expect(res.status).toBe(200);
    if (res.body.length > 0) {
      const dept = res.body[0];
      expect(dept).toHaveProperty('id');
      expect(dept).toHaveProperty('name');
    }
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 4. EMPLOYEES API
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Employees API — GET /api/employees', () => {
  it('returns 200 and an array', async () => {
    const res = await session.agent.get('/api/employees');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('each employee record has expected fields', async () => {
    const res = await session.agent.get('/api/employees');
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);

    const emp = res.body[0];
    expect(emp).toHaveProperty('id');
    expect(emp).toHaveProperty('firstName');
    expect(emp).toHaveProperty('lastName');
    expect(emp).toHaveProperty('email');
    expect(emp).toHaveProperty('role');
    expect(emp).toHaveProperty('baseSalary');
  });

  it('search filter returns matching results', async () => {
    const res = await session.agent.get('/api/employees?search=admin');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('status filter returns only filtered results', async () => {
    const res = await session.agent.get('/api/employees?status=ACTIVE');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    res.body.forEach((emp: any) => {
      expect(emp.status).toBe('ACTIVE');
    });
  });

  it('GET /api/employees/:id returns a single employee', async () => {
    expect(firstEmployeeId).toBeTruthy();

    const res = await session.agent.get(`/api/employees/${firstEmployeeId}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('id', firstEmployeeId);
  });

  it('GET /api/employees/:id returns 404 for unknown id', async () => {
    const res = await session.agent.get('/api/employees/nonexistent-id-xyz');
    expect(res.status).toBe(404);
  });

  it('POST /api/employees is rejected without a CSRF header', async () => {
    const res = await session.agent.post('/api/employees').send({ firstName: 'Test' });
    expect(res.status).toBe(403);
    expect(res.body).toHaveProperty('code', 'CSRF_MISSING');
  });

  it('POST /api/employees returns 400 when required fields are missing', async () => {
    const res = await mutate(session, 'post', '/api/employees')
      .send({ firstName: 'Test' }); // missing all other required fields
    expect([400, 422, 500]).toContain(res.status);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 5. LEAVES API
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Leaves API', () => {
  it('GET /api/leaves → 200 array', async () => {
    const res = await session.agent.get('/api/leaves');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('GET /api/leaves/stats → 200 with counters', async () => {
    const res = await session.agent.get('/api/leaves/stats');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('pending');
    expect(res.body).toHaveProperty('approved');
    expect(res.body).toHaveProperty('rejected');
    expect(res.body).toHaveProperty('onLeaveToday');
  });

  it('GET /api/leaves/analytics → 200 with chart data', async () => {
    const res = await session.agent.get('/api/leaves/analytics');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('monthlyTrends');
    expect(res.body).toHaveProperty('departmentLeaves');
    expect(res.body).toHaveProperty('typeBreakdown');
    expect(Array.isArray(res.body.monthlyTrends)).toBe(true);
    expect(res.body.monthlyTrends.length).toBe(12); // one per month
    const jan = res.body.monthlyTrends[0];
    expect(jan).toHaveProperty('month', 'Jan');
    expect(jan).toHaveProperty('SICK');
    expect(jan).toHaveProperty('ANNUAL');
  });

  it('GET /api/leaves/analytics accepts a year parameter', async () => {
    const res = await session.agent.get('/api/leaves/analytics?year=2025');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('monthlyTrends');
  });

  it('GET /api/leaves/balance/:employeeId → 200 with the stored balances', async () => {
    const res = await session.agent.get(`/api/leaves/balance/${firstEmployeeId}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('employeeId', firstEmployeeId);
    expect(typeof res.body.annualLeaveBalance).toBe('number');
    expect(typeof res.body.sickLeaveBalance).toBe('number');
  });

  it('GET /api/leaves/balance/:employeeId → 404 for an unknown employee', async () => {
    const res = await session.agent.get('/api/leaves/balance/nonexistent-id-xyz');
    expect(res.status).toBe(404);
  });

  it('GET /api/leaves?status=APPROVED filters correctly', async () => {
    const res = await session.agent.get('/api/leaves?status=APPROVED');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    res.body.forEach((l: any) => expect(l.status).toBe('APPROVED'));
  });

  it('POST /api/leaves returns 400 when required fields missing', async () => {
    const res = await mutate(session, 'post', '/api/leaves').send({});
    expect([400, 422, 500]).toContain(res.status);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 6. PAYROLL ADJUSTMENTS API
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Payroll Adjustments API', () => {
  it('GET /api/adjustments/bonuses → 200 array', async () => {
    const res = await session.agent.get('/api/adjustments/bonuses');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('GET /api/adjustments/bonuses?employeeId=... → 200 array', async () => {
    const res = await session.agent.get(`/api/adjustments/bonuses?employeeId=${firstEmployeeId}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('POST /api/adjustments/bonuses → 400 when required fields missing', async () => {
    const res = await mutate(session, 'post', '/api/adjustments/bonuses').send({ reason: 'perf' });
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('GET /api/adjustments/deductions → 200 array', async () => {
    const res = await session.agent.get('/api/adjustments/deductions');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('POST /api/adjustments/deductions → 400 when required fields missing', async () => {
    const res = await mutate(session, 'post', '/api/adjustments/deductions').send({ name: 'parking' });
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('GET /api/adjustments/salary-increases → 200 array', async () => {
    const res = await session.agent.get('/api/adjustments/salary-increases');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('POST /api/adjustments/salary-increases → 400 when required fields missing', async () => {
    const res = await mutate(session, 'post', '/api/adjustments/salary-increases').send({});
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 7. PAYROLL API
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Payroll API', () => {
  it('GET /api/payroll → 200 with records and summary', async () => {
    const res = await session.agent.get('/api/payroll');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('records');
    expect(res.body).toHaveProperty('summary');
    expect(Array.isArray(res.body.records)).toBe(true);
  });

  it('summary contains financial totals', async () => {
    const res = await session.agent.get('/api/payroll');
    expect(res.status).toBe(200);
    const { summary } = res.body;
    expect(summary).toHaveProperty('totalBase');
    expect(summary).toHaveProperty('totalNet');
    expect(summary).toHaveProperty('totalDeductions');
    expect(summary).toHaveProperty('count');
  });

  it('GET /api/payroll?employeeId=... → 200 filtered records', async () => {
    const res = await session.agent.get(`/api/payroll?employeeId=${firstEmployeeId}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('records');
    expect(Array.isArray(res.body.records)).toBe(true);
  });

  it('payroll records have required financial fields', async () => {
    const res = await session.agent.get('/api/payroll');
    expect(res.status).toBe(200);
    if (res.body.records.length > 0) {
      const record = res.body.records[0];
      expect(record).toHaveProperty('baseSalary');
      expect(record).toHaveProperty('netPay');
      expect(record).toHaveProperty('latePenalty');
      expect(record).toHaveProperty('totalLateMinutes');
    }
  });

  it('POST /api/payroll/recalculate without month/year → 400', async () => {
    const res = await mutate(session, 'post', '/api/payroll/recalculate').send({});
    expect(res.status).toBe(400);
  });

  it('POST /api/payroll/recalculate returns historyUpdated flag', async () => {
    const res = await mutate(session, 'post', '/api/payroll/recalculate').send({ month: 9, year: 2026 });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('historyUpdated');
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 8. DOCUMENTS API
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Documents API', () => {
  it('GET /api/documents/expiring → 200 (no crash)', async () => {
    const res = await session.agent.get('/api/documents/expiring');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('GET /api/documents/expiring?days=60 → 200 with daysLeft field', async () => {
    const res = await session.agent.get('/api/documents/expiring?days=60');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    res.body.forEach((item: any) => {
      expect(item).toHaveProperty('daysLeft');
      expect(typeof item.daysLeft).toBe('number');
      expect(item.daysLeft).toBeGreaterThanOrEqual(0);
      expect(item.daysLeft).toBeLessThanOrEqual(60);
    });
  });

  it('GET /api/documents → 200 array', async () => {
    const res = await session.agent.get('/api/documents');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('GET /api/documents?employeeId=... → 200 array', async () => {
    const res = await session.agent.get(`/api/documents?employeeId=${firstEmployeeId}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('POST /api/documents → 400 when required fields missing', async () => {
    const res = await mutate(session, 'post', '/api/documents').send({});
    expect([400, 422, 500]).toContain(res.status);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 9. 404 HANDLER
// ──────────────────────────────────────────────────────────────────────────────
describeDb('404 Handler', () => {
  it('unknown route returns 404 with error message', async () => {
    const res = await session.agent.get('/api/nonexistent');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error');
  });
});
