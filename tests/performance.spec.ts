import { test } from '@playwright/test';

test('HR System Full Performance Benchmark', async ({ page }) => {
  console.log('\n====================================');
  console.log('🚀 دەستپێکردنی پشکنینی خێرایی سیستەم');
  console.log('====================================\n');

  // 1. Login & Dashboard Measurement
  let startTime = Date.now();
  await page.goto('https://ecdae569-5bae-46bc-9c5e-93df3cb89eb3-00-1jzbilgvl9wyn.janeway.replit.dev/login');
  await page.fill('input[type="email"]', 'admin@admin.com'); // گۆڕینی بۆ ئیمەیڵی ئەدمینەکەت
  await page.fill('input[type="password"]', 'password'); // گۆڕینی بۆ پاسۆردەکەت
  await page.click('button[type="submit"]');
  await page.waitForURL('**/');
  await page.waitForLoadState('networkidle'); // چاوەڕێ دەکات تا هیچ ڕیکوێستێک نامێنێت
  console.log(`⏱️ خێرایی لۆگین و هێنانەدی داشبۆرد: ${Date.now() - startTime}ms`);

  // 2. Employees Page
  startTime = Date.now();
  await page.click('a[href="/employees"], text="کارمەندان"'); // کلیک لە سایدبار
  await page.waitForLoadState('networkidle');
  console.log(`⏱️ خێرایی کردنەوەی لیستی کارمەندان: ${Date.now() - startTime}ms`);

  // 3. Attendance Page
  startTime = Date.now();
  await page.click('a[href="/attendance"], text="ئامادەبوون"');
  await page.waitForLoadState('networkidle');
  console.log(`⏱️ خێرایی کردنەوەی لاپەڕەی ئامادەبوون: ${Date.now() - startTime}ms`);

  // 4. Payroll Page
  startTime = Date.now();
  await page.click('a[href="/payroll"], text="مووچە"');
  await page.waitForLoadState('networkidle');
  console.log(`⏱️ خێرایی حیساباتی مووچە: ${Date.now() - startTime}ms`);

  console.log('\n✅ پشکنینەکە کۆتایی هات.');
  console.log('====================================\n');
});
