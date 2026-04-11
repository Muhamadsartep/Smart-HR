import { defineConfig, devices } from '@playwright/test';
import fs from 'fs';
import path from 'path';

/**
 * Find a system Chromium binary installed via Nix.
 * We scan /nix/store for directories named "chromium-<version>" (not "ungoogled-chromium")
 * and return the first matching binary. This avoids shell glob expansion hangs.
 */
function findSystemChromium(): string | undefined {
  // 1. Prefer an env override so CI / local dev can point anywhere.
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;

  // 2. Scan the Nix store for a vanilla Chromium (not ungoogled).
  const store = '/nix/store';
  try {
    const entries = fs.readdirSync(store);
    for (const entry of entries) {
      // Match e.g. "qa9cnw4v5xk…-chromium-138.0.7204.100" but NOT "…-ungoogled-chromium-…"
      if (/^[a-z0-9]+-chromium-\d/.test(entry) && !entry.includes('ungoogled')) {
        const bin = path.join(store, entry, 'bin', 'chromium');
        if (fs.existsSync(bin)) return bin;
      }
    }
  } catch {
    // /nix/store not available (outside Replit) — fall through
  }

  return undefined;
}

const chromiumExecutablePath = findSystemChromium();

// Tell Playwright not to check for OS-level browser dependencies — we rely
// on the Nix-provided system Chromium, which already has everything it needs.
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';

export default defineConfig({
  globalSetup: './tests/global-setup.ts',
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],

  use: {
    baseURL: 'http://localhost:5000',
    headless: true,
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Override the browser binary with the Nix system Chromium when available.
        ...(chromiumExecutablePath ? { executablePath: chromiumExecutablePath } : {}),
      },
    },
  ],
});
