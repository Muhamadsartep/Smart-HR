import { test } from '@playwright/test';

test('HR System - Full Module Benchmark', async ({ page }) => {
  test.setTimeout(150000); // کاتی پێویست بۆ تێپەڕاندنی خاویی ڕیپڵیت

  console.log('\n📊 دەستپێکردنی پشکنینی گشتگیری خێرایی');
  console.log('----------------------------------------');

  // 1. Login
  let start = Date.now();
  await page.goto('http://localhost:4173/login');
  await page.waitForSelector('input[type="email"]', { timeout: 60000 });
  await page.fill('input[type="email"]', 'admin@admin.com');
  await page.fill('input[type="password"]', 'password');
  await page.click('button[type="submit"]');
  await page.waitForURL('**/');
  await page.waitForLoadState('networkidle');
  console.log(`⏱️ لۆگین و داشبۆرد: ${Date.now() - start}ms`);

  const modules = [
    { name: 'کارمەندان', url: '/employees' },
    { name: 'ئامادەبوون', url: '/attendance' },
    { name: 'مووچە', url: '/payroll' },
    { name: 'مۆڵەتەکان', url: '/leaves' },
    { name: 'ڕاپۆرتەکان', url: '/reports' },
    { name: 'بەڵگەنامەکان', url: '/documents' },
    { name: 'ڕێکخستنەکان', url: '/settings' }
  ];

  // 2. Loop through all modules
  for (const mod of modules) {
    start = Date.now();
    await page.goto('http://localhost:4173' + mod.url);
    await page.waitForLoadState('networkidle');
    console.log(`⏱️ کردنەوەی ${mod.name}: ${Date.now() - start}ms`);
  }

  console.log('----------------------------------------');
  console.log('✅ پشکنینی گشتگیر کۆتایی هات.\n');
});
