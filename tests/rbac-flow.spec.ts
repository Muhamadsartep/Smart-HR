/**
 * E2E RBAC flow: Super Admin disables a feature for a tenant,
 * then verifies the tenant admin no longer sees that sidebar item.
 *
 * Feature under test: `shifts` → sidebar label "بەڕێوەبردنی شفتەکان"
 *
 * Requires:
 *   - PLATFORM_ADMIN_EMAILS=admin@gmc.com in env
 *   - App running on http://localhost:5000 (both frontend & API)
 *   - System Chromium available (configured in playwright.config.ts)
 */

import { test, expect, APIRequestContext, request as playwrightRequest } from '@playwright/test';

// ── Constants ────────────────────────────────────────────────────────────────

const BASE_URL      = 'http://localhost:5000';
const API           = `${BASE_URL}/api`;

const SA_SLUG       = '';             // platform admin login needs no tenant slug
const SA_EMAIL      = 'admin@gmc.com';
const SA_PASSWORD   = 'password123';

const TEST_SLUG     = 'e2erbac';          // short, lowercase, no collision risk
const TEST_NAME     = 'E2E RBAC Test Org';
const TEST_ADMIN_EMAIL    = 'e2eadmin@e2erbac.test';
const TEST_ADMIN_PASSWORD = 'E2eRbac#999';
const TEST_ADMIN_FIRST    = 'E2E';
const TEST_ADMIN_LAST     = 'Admin';

const FEATURE_KEY   = 'shifts';
const SIDEBAR_LABEL = 'بەڕێوەبردنی شفتەکان';

// All 22 feature keys enabled by default for the test tenant
const ALL_FEATURES = [
  'dashboard','staff_add','staff_list','departments','recruitment','compliance',
  'orgchart','performance','announcements','reports','accounting','shifts',
  'attendance_log','attendance_auto','schedules','leave_dashboard','leave_requests',
  'payroll','personal_details','settings','access_control','permissions',
];

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Login via API and return the JWT token.
 *  Pass an empty slug for the super admin — the server will find them by email. */
async function apiLogin(
  api: APIRequestContext,
  tenantSlug: string,
  email: string,
  password: string,
): Promise<string> {
  const reqBody: Record<string, string> = { email, password };
  if (tenantSlug) reqBody.tenantSlug = tenantSlug;
  const res = await api.post(`${API}/auth/login`, { data: reqBody });
  if (!res.ok()) {
    throw new Error(`Login failed (${res.status()}): ${await res.text()}`);
  }
  const resBody = await res.json();
  const token: string = resBody.token ?? resBody.accessToken;
  if (!token) throw new Error('No token in login response');
  return token;
}

let tenantId: number | string | null = null;

// ── Setup ────────────────────────────────────────────────────────────────────

test.beforeAll(async () => {
  const api = await playwrightRequest.newContext();

  // 1) Authenticate as super admin
  const saToken = await apiLogin(api, SA_SLUG, SA_EMAIL, SA_PASSWORD);
  const authHeaders = { Authorization: `Bearer ${saToken}` };

  // 2) Delete leftover tenant from a previous failed run (ignore errors)
  const listRes = await api.get(`${API}/super-admin/tenants`, { headers: authHeaders });
  if (listRes.ok()) {
    const tenants: any[] = await listRes.json();
    const old = tenants.find((t: any) => t.slug === TEST_SLUG);
    if (old) {
      await api.delete(`${API}/super-admin/tenants/${old.id}`, { headers: authHeaders });
    }
  }

  // 3) Create the test tenant with ALL features enabled
  const createRes = await api.post(`${API}/super-admin/tenants`, {
    headers: authHeaders,
    data: {
      name:               TEST_NAME,
      slug:               TEST_SLUG,
      adminEmail:         TEST_ADMIN_EMAIL,
      adminPassword:      TEST_ADMIN_PASSWORD,
      adminFirstName:     TEST_ADMIN_FIRST,
      adminLastName:      TEST_ADMIN_LAST,
      enabledFeatures:    ALL_FEATURES,
    },
  });

  if (!createRes.ok()) {
    throw new Error(`Failed to create test tenant (${createRes.status()}): ${await createRes.text()}`);
  }

  const created = await createRes.json();
  tenantId = created.id ?? created.tenant?.id;
  if (!tenantId) throw new Error('Tenant created but no id returned');

  await api.dispose();
});

// ── Teardown ─────────────────────────────────────────────────────────────────

test.afterAll(async () => {
  if (!tenantId) return;
  const api = await playwrightRequest.newContext();
  try {
    const saToken = await apiLogin(api, SA_SLUG, SA_EMAIL, SA_PASSWORD);
    await api.delete(`${API}/super-admin/tenants/${tenantId}`, {
      headers: { Authorization: `Bearer ${saToken}` },
    });
  } finally {
    await api.dispose();
  }
});

// ── Test ─────────────────────────────────────────────────────────────────────

test('Super Admin disables shifts → tenant admin no longer sees shifts in sidebar', async ({ page }) => {

  // ── PART 1: Super Admin disables the feature via UI ─────────────────────

  await page.goto('/system-admin-door');
  await expect(page).toHaveURL(/system-admin-door/);

  // Fill super-admin login form (SuperAdminLogin uses placeholders, not labels)
  await page.getByPlaceholder('admin@system.com').fill(SA_EMAIL);
  await page.getByPlaceholder('••••••••••').first().fill(SA_PASSWORD);
  await page.getByRole('button', { name: /authenticate/i }).click();

  // Should land on the super-admin dashboard
  await page.waitForURL('**/super-admin', { timeout: 20_000 });

  // Wait for the tenant card to appear
  await expect(page.getByText(TEST_NAME)).toBeVisible({ timeout: 20_000 });

  // The dashboard renders tenants as MUI Cards, not table rows.
  // Find the card containing our test tenant's name, then click the first IconButton
  // (the pencil/edit button — Tooltip title "Edit tenant").
  const tenantCard = page.locator('.MuiCard-root').filter({ hasText: TEST_NAME }).first();
  const editButton = tenantCard.getByRole('button').first();
  await editButton.click();

  // Edit dialog should open
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/Edit Tenant/i)).toBeVisible();

  // Find the shifts checkbox by its Kurdish label and uncheck it
  const shiftsCheckbox = page.getByLabel(SIDEBAR_LABEL);
  await expect(shiftsCheckbox).toBeChecked({ timeout: 10_000 });
  await shiftsCheckbox.uncheck();
  await expect(shiftsCheckbox).not.toBeChecked();

  // Save changes
  await page.getByRole('button', { name: /save changes/i }).click();

  // Dialog should close after a successful save
  await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 20_000 });

  // ── PART 2: Log out of super-admin session ───────────────────────────────

  // The super-admin panel has no "Sign Out" button, so clear storage directly.
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.goto('/login');
  await expect(page).toHaveURL(/login/);

  // ── PART 3: Tenant admin logs in ────────────────────────────────────────

  await page.getByPlaceholder(/e\.g\. gmc or shyaw/i).fill(TEST_SLUG);
  await page.getByPlaceholder(/you@organisation\.com/i).fill(TEST_ADMIN_EMAIL);
  await page.getByPlaceholder('••••••••••').fill(TEST_ADMIN_PASSWORD);
  // The login button text is language-dependent (Kurdish default: "چوونەژوورەوە")
  // Use the submit button role instead of matching text.
  await page.locator('button[type="submit"]').click();

  // Should navigate away from login (to dashboard)
  await page.waitForURL(/^(?!.*login).*$/, { timeout: 30_000 });

  // Wait for the sidebar to fully render.
  // The Sidebar renders as MUI Box (div), so we wait for any known static menu item
  // that will always be present regardless of feature flags — the dashboard link.
  await expect(page.getByText('داشبۆرد').first()).toBeVisible({ timeout: 20_000 });

  // ── PART 4: Assert shifts item is GONE from sidebar ──────────────────────

  // Expand the sidebar if it is collapsed (collapsed = icon-only, no text).
  // We check for the collapse toggle button (aria-label set by Tooltip title)
  // and click it when the sidebar is in icon-only mode.
  const collapseToggle = page.locator('button[title="Expand sidebar"]');
  if (await collapseToggle.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await collapseToggle.click();
    await page.waitForTimeout(500); // let animation settle
  }

  await expect(page.getByText(SIDEBAR_LABEL)).not.toBeVisible({ timeout: 15_000 });
});
