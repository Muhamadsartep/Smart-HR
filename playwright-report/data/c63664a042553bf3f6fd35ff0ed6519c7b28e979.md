# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: full-audit.spec.ts >> HR System - Full Module Benchmark
- Location: tests/full-audit.spec.ts:3:1

# Error details

```
TimeoutError: page.waitForSelector: Timeout 60000ms exceeded.
Call log:
  - waiting for locator('input[type="email"]') to be visible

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
  3  | test('HR System - Full Module Benchmark', async ({ page }) => {
  4  |   test.setTimeout(150000); // کاتی پێویست بۆ تێپەڕاندنی خاویی ڕیپڵیت
  5  | 
  6  |   console.log('\n📊 دەستپێکردنی پشکنینی گشتگیری خێرایی');
  7  |   console.log('----------------------------------------');
  8  | 
  9  |   // 1. Login
  10 |   let start = Date.now();
  11 |   await page.goto('/login');
> 12 |   await page.waitForSelector('input[type="email"]', { timeout: 60000 });
     |              ^ TimeoutError: page.waitForSelector: Timeout 60000ms exceeded.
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
  33 |     await page.goto(mod.url);
  34 |     await page.waitForLoadState('networkidle');
  35 |     console.log(`⏱️ کردنەوەی ${mod.name}: ${Date.now() - start}ms`);
  36 |   }
  37 | 
  38 |   console.log('----------------------------------------');
  39 |   console.log('✅ پشکنینی گشتگیر کۆتایی هات.\n');
  40 | });
  41 | 
```