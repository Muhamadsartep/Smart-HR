# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: full-audit.spec.ts >> HR System - Full Module Benchmark
- Location: tests/full-audit.spec.ts:3:1

# Error details

```
Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:4173/login
Call log:
  - navigating to "http://localhost:4173/login", waiting until "load"

```

# Test source

```ts
  1  | import { test } from '@playwright/test';
  2  | 
  3  | test('HR System - Full Module Benchmark', async ({ page }) => {
  4  |   test.setTimeout(150000); // کاتی پێویست بۆ تێپەڕاندنی خاویی ڕیپڵیت
  5  | 
  6  |   console.log('\n📊 دەستپێکردنی پشکنینی گشتگیری خێرایی');
  7  |   console.log('----------------------------------------');
  8  | 
  9  |   // 1. Login
  10 |   let start = Date.now();
> 11 |   await page.goto('http://localhost:4173/login');
     |              ^ Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:4173/login
  12 |   await page.waitForSelector('input[type="email"]', { timeout: 60000 });
  13 |   await page.fill('input[type="email"]', 'admin@admin.com');
  14 |   await page.fill('input[type="password"]', 'password');
  15 |   await page.click('button[type="submit"]');
  16 |   await page.waitForURL('**/');
  17 |   await page.waitForLoadState('networkidle');
  18 |   console.log(`⏱️ لۆگین و داشبۆرد: ${Date.now() - start}ms`);
  19 | 
  20 |   const modules = [
  21 |     { name: 'کارمەندان', url: '/employees' },
  22 |     { name: 'ئامادەبوون', url: '/attendance' },
  23 |     { name: 'مووچە', url: '/payroll' },
  24 |     { name: 'مۆڵەتەکان', url: '/leaves' },
  25 |     { name: 'ڕاپۆرتەکان', url: '/reports' },
  26 |     { name: 'بەڵگەنامەکان', url: '/documents' },
  27 |     { name: 'ڕێکخستنەکان', url: '/settings' }
  28 |   ];
  29 | 
  30 |   // 2. Loop through all modules
  31 |   for (const mod of modules) {
  32 |     start = Date.now();
  33 |     await page.goto('http://localhost:4173' + mod.url);
  34 |     await page.waitForLoadState('networkidle');
  35 |     console.log(`⏱️ کردنەوەی ${mod.name}: ${Date.now() - start}ms`);
  36 |   }
  37 | 
  38 |   console.log('----------------------------------------');
  39 |   console.log('✅ پشکنینی گشتگیر کۆتایی هات.\n');
  40 | });
  41 | 
```