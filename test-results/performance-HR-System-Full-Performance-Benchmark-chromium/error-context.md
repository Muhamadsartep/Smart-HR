# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: performance.spec.ts >> HR System Full Performance Benchmark
- Location: tests/performance.spec.ts:3:1

# Error details

```
TimeoutError: page.fill: Timeout 20000ms exceeded.
Call log:
  - waiting for locator('input[type="email"]')

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - generic [ref=e4]:
    - generic [ref=e5]:
      - generic [ref=e7]:
        - img [ref=e9]
        - paragraph [ref=e13]: Kalar HR
      - generic [ref=e14]:
        - generic [ref=e15]:
          - paragraph [ref=e17]: HR Management
          - paragraph [ref=e19]: Payroll
          - paragraph [ref=e21]: Attendance
          - paragraph [ref=e23]: Leave Tracking
        - paragraph [ref=e24]: The Future of Enterprise HR
        - paragraph [ref=e25]: سیستەمی بەڕێوەبردنی پێشکەوتوو
        - paragraph [ref=e26]: Streamline every aspect of your workforce
        - generic [ref=e27]:
          - generic [ref=e28]:
            - paragraph [ref=e29]: 10k+
            - paragraph [ref=e30]: Employees managed
          - generic [ref=e31]:
            - paragraph [ref=e32]: 99.9%
            - paragraph [ref=e33]: Uptime SLA
          - generic [ref=e34]:
            - paragraph [ref=e35]: 50+
            - paragraph [ref=e36]: Organisations
      - generic [ref=e37]:
        - paragraph [ref=e38]: © 2025 Kalar HR — Muhammad IT
        - paragraph [ref=e40]: ● SYSTEM ONLINE
    - generic [ref=e42]:
      - generic [ref=e43]:
        - generic [ref=e44]:
          - generic [ref=e45]:
            - img [ref=e47]
            - paragraph [ref=e51]: Kalar HR
          - paragraph [ref=e52]: Welcome back
          - paragraph [ref=e53]: Sign in to your organisation portal
        - generic [ref=e54]:
          - generic [ref=e55]:
            - paragraph [ref=e56]: Email Address
            - generic [ref=e58]:
              - textbox "you@organisation.com" [ref=e59]
              - img [ref=e61]
              - group
          - generic [ref=e64]:
            - paragraph [ref=e65]: Password
            - generic [ref=e67]:
              - textbox "••••••••••" [ref=e68]
              - generic [ref=e69]:
                - button [ref=e70] [cursor=pointer]:
                  - img [ref=e71]
                - img [ref=e74]
              - group
          - button "چوونەژوورەوە" [ref=e77] [cursor=pointer]:
            - text: چوونەژوورەوە
            - img [ref=e79]
        - paragraph [ref=e82]: دروست کراوە لەلایەن Muhammad IT
      - paragraph [ref=e83]: Multi-Tenant HR & Payroll SaaS
  - region "Notifications alt+T"
```

# Test source

```ts
  1  | import { test } from '@playwright/test';
  2  | 
  3  | test('HR System Full Performance Benchmark', async ({ page }) => {
  4  |   console.log('\n====================================');
  5  |   console.log('🚀 دەستپێکردنی پشکنینی خێرایی سیستەم');
  6  |   console.log('====================================\n');
  7  | 
  8  |   // 1. Login & Dashboard Measurement
  9  |   let startTime = Date.now();
  10 |   await page.goto('/login');
> 11 |   await page.fill('input[type="email"]', 'admin@admin.com'); // گۆڕینی بۆ ئیمەیڵی ئەدمینەکەت
     |              ^ TimeoutError: page.fill: Timeout 20000ms exceeded.
  12 |   await page.fill('input[type="password"]', 'password'); // گۆڕینی بۆ پاسۆردەکەت
  13 |   await page.click('button[type="submit"]');
  14 |   await page.waitForURL('**/');
  15 |   await page.waitForLoadState('networkidle'); // چاوەڕێ دەکات تا هیچ ڕیکوێستێک نامێنێت
  16 |   console.log(`⏱️ خێرایی لۆگین و هێنانەدی داشبۆرد: ${Date.now() - startTime}ms`);
  17 | 
  18 |   // 2. Employees Page
  19 |   startTime = Date.now();
  20 |   await page.click('a[href="/employees"], text="کارمەندان"'); // کلیک لە سایدبار
  21 |   await page.waitForLoadState('networkidle');
  22 |   console.log(`⏱️ خێرایی کردنەوەی لیستی کارمەندان: ${Date.now() - startTime}ms`);
  23 | 
  24 |   // 3. Attendance Page
  25 |   startTime = Date.now();
  26 |   await page.click('a[href="/attendance"], text="ئامادەبوون"');
  27 |   await page.waitForLoadState('networkidle');
  28 |   console.log(`⏱️ خێرایی کردنەوەی لاپەڕەی ئامادەبوون: ${Date.now() - startTime}ms`);
  29 | 
  30 |   // 4. Payroll Page
  31 |   startTime = Date.now();
  32 |   await page.click('a[href="/payroll"], text="مووچە"');
  33 |   await page.waitForLoadState('networkidle');
  34 |   console.log(`⏱️ خێرایی حیساباتی مووچە: ${Date.now() - startTime}ms`);
  35 | 
  36 |   console.log('\n✅ پشکنینەکە کۆتایی هات.');
  37 |   console.log('====================================\n');
  38 | });
  39 | 
```