# 📋 بەڵگەنامەی تەکنیکی — سیستەمی HR و مووچەی Shahd

> **وەشان:** 1.0 — نووسراوی بە کوردی سۆرانی  
> **پرۆژە:** Shahd HR System — سیستەمی بەڕێوەبردنی کارمەند و مووچە  
> **مەبەست:** بەڵگەنامەی تەکنیکی بۆ تیمی داڕووخستن و چاکسازی

---

## 📑 پەڕتووکی ناوەڕۆک

1. [Stack تەکنیکی](#1-stack-تەکنیکی)
2. [ئەندازیاری ئەمنییەت](#2-ئەندازیاری-ئەمنییەت)
3. [چوونەژوورەوە و سەرەتای کار — Auth & Onboarding](#3-چوونەژوورەوە-و-سەرەتای-کار)
4. [لۆجیکی بازرگانی — گواستنەوەی شیفت](#4-لۆجیکی-بازرگانی--گواستنەوەی-شیفت)
5. [باکئەپی خودکار — Automated Backups](#5-باکئەپی-خودکار)
6. [دوگمەی بەدواچووندانی ئەورژانسی — Kill Switch](#6-دوگمەی-بەدواچووندانی-ئەورژانسی)

---

## 1. Stack تەکنیکی

### 🖥️ پاشەکەوت (Backend)

| تەکنەلۆژیا | وەشان | مەبەست |
|---|---|---|
| **Node.js** | v20 LTS | ژینگەی کارکردنی JavaScript لەسەر سێرڤەر |
| **Express** | v5 | فریمووەرکی HTTP بۆ دروستکردنی API |
| **TypeScript** | ~5.8 | جۆرەسازی ستاتیکی بۆ JavaScript |
| **Prisma ORM** | v5.22 | بەڕێوەبردنی داتابەیس بە شێوەی تایپ-سەیف |
| **PostgreSQL** | v16 | داتابەیسی ستەند SQL بۆ هەموو داتاکان |
| **tsx** | v4 | بەکارهێنانی TypeScript بەرەوپێش بەبێ کۆمپایل |
| **bcryptjs** | v3 | هاشکردنی وشەی نهێنی |
| **jsonwebtoken** | v9 | دروستکردن و پشکنینی JWT |
| **otplib** | v11 | دروستکردنی TOTP بۆ 2FA |
| **node-cron** | latest | بەرنامەریزی ئەرکەکانی خودکار |
| **multer** | v2 | مەنیجکردنی فایلە داگیراوەکان |
| **helmet** | v8 | سەربەستکردنی سەرپۆشەکانی HTTP بۆ ئەمنییەت |
| **compression** | v1 | فشاردنی وەڵامەکان (Gzip/Brotli) |

### 🌐 پێشەکەوت (Frontend)

| تەکنەلۆژیا | وەشان | مەبەست |
|---|---|---|
| **React** | v19 | فریمووەرکی UI |
| **Vite** | v6 | ئامرازی بیناکردن و سێرڤەری گەشەپێدانی خێرا |
| **TypeScript** | ~5.8 | جۆرەسازی ستاتیکی |
| **Tailwind CSS** | v4 | فریمووەرکی CSS بەرین بە کلاس |
| **MUI (Material UI)** | v7 | پەیکانەی کۆمپۆنێنتی ئامادە |
| **TanStack Query** | v5 | بەڕێوەبردنی حالەتی سێرڤەر و کاش |
| **React Router** | v7 | ڕووتینگی SPA |
| **Recharts** | v3 | چارتەکانی داتا |
| **Framer Motion** | v12 | ئەنیمەیشن |

### 🗄️ داتابەیس — Prisma Schema

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

ئەنتیتیە سەرەکیەکان: `Tenant`, `Employee`, `Department`, `Role`, `Attendance`, `Leave`, `Payroll`, `Shift`, `ShiftSwap`, `ShiftTemplate`, `Candidate`, `Document`, `PerformanceReview`, `Announcement`, `License`, `AuditLog`, `SystemSettings`

---

## 2. ئەندازیاری ئەمنییەت

### 🍪 2-1. کوکیەکانی httpOnly — JWT Auth

JWT تۆکێن **هەرگیز** لە `localStorage` پاشەکەوت ناکرێت. لەجیاتی ئەوە، لە کوکیێکی `httpOnly` دانراوە:

```typescript
// server/src/routes/auth.ts
function authCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,       // JavaScript ناتوانێت بیخوێنێتەوە — دژ بە XSS
    secure: isProd,       // تەنها لەسەر HTTPS
    sameSite: 'strict',  // دژ بە CSRF — کراس-سایت ناشێتەوە
    path: '/',
    maxAge: 8 * 60 * 60 * 1000,  // ٨ کاتژمێر
  };
}
```

**چرایی ئەمە:** هەر JavaScript کۆدێک لەسەر تاوبڵۆ (XSS) ناتوانێت کوکیەکەی بخوێنێتەوە، بۆیە تۆکێن دزرانیاب نییە.

---

### 🛡️ 2-2. پاراستنی CSRF — شێوازی Double-Submit Cookie

**پرۆبلەم:** فریمووەرکی خۆمالە (مانگای ئاڵوگۆڕ) دەتوانێت داوایە مووتەیشن‌داری ببەرێوە بە ناوی بەکارهێنەری چوونەژوورەوەبووی.

**چارەسەر:** دوو-سوپاردنی کوکی:

```
┌─────────────────────────────────────────────────────────────────┐
│  1. سێرڤەر → کلایەنت                                            │
│     GET /api/csrf-token                                         │
│     ⤷  دابەشکردنی csrf_token (کوکی، نا-httpOnly)               │
│                                                                  │
│  2. کلایەنت → سێرڤەر (هەر POST/PUT/PATCH/DELETE)               │
│     Cookie: csrf_token=abc123                                   │
│     X-CSRF-Token: abc123   ← ئەمەش لەم سەرپۆشەدایە             │
│                                                                  │
│  3. سێرڤەر                                                       │
│     crypto.timingSafeEqual(cookie, header) → ئەگەر جیاواز بوو   │
│     ↳ 403 CSRF_INVALID                                          │
└─────────────────────────────────────────────────────────────────┘
```

```typescript
// server/src/middleware/csrf.ts
const a = Buffer.from(cookieToken);
const b = Buffer.from(headerToken);
if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
  return res.status(403).json({
    error: 'CSRF token mismatch. Refresh the page and try again.',
    code: 'CSRF_INVALID',
  });
}
```

**ڕووتەکانی ئازادکراو لە CSRF:**
- `POST /api/auth/login` — هێشتا هیچ کوکییەک نییە
- `POST /api/auth/2fa/verify` — `tempToken` لە جەستەکە ئەمینیەت دیاری دەکات
- `POST /api/auth/change-initial-password` — وشەی نهێنی هێشتا گۆڕراوە نییە

---

### 📝 2-3. لایەری میانی ئۆدیت — Audit Logs Middleware

هەر گۆڕانکاریێکی سەرەکی (کرێکاران، مووچە، مۆڵەت) خودکارانە تۆمارکراوە:

```typescript
// server/src/middleware/audit.ts
export function auditMiddleware(entityName: EntityName) {
  return async (req, res, next) => {
    // 1. تۆمارنەکردنی داوای GET
    const action = actionFor(req.method); // POST→CREATE, PUT→UPDATE, DELETE→DELETE
    if (!action) return next();

    // 2. گرتنی حالەتی کۆنی پێش گۆڕانکاری (بۆ UPDATE/DELETE)
    let oldValues = await ENTITY_MODEL[entityName](entityIdParam, tenantId);

    // 3. گرتنی حالەتی نوێی دوای گۆڕانکاری (لە وەڵامی JSON)
    const originalJson = res.json.bind(res);
    res.json = (body) => { capturedBody = body; return originalJson(body); };

    // 4. تۆمارکردنی خەتی ئۆدیت دوای تەواوبوونی وەڵام
    res.on('finish', () => {
      prisma.auditLog.create({
        data: {
          tenantId, userId, userEmail, action, entityName,
          oldValues: sanitize(oldValues),
          newValues: sanitize(capturedBody),
          ipAddress, method, path, statusCode,
        },
      }).catch(/* هەرگیز داواکەی ناشکێنێت */);
    });

    next();
  };
}
```

**کلیلەکانی هەستیار کە تا ئەبەد دەسڕێتەوە:**
`password`, `passwordhash`, `token`, `jwt`, `secret`, `apikey`, `cookie`

سیستەمی ئۆدیت لەسەر ئەم ڕووتانە چالاکە: `/employees`, `/payroll`, `/leaves`

---

### ⏱️ 2-4. کەمکردنەوەی ڕیژەی داوا — Rate Limiting

```typescript
// server/src/middleware/rateLimit.ts

// لۆگینی ئاسایی
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,  // ١٥ خولەک
  limit: 10,                  // ١٠ هەوڵ
  skipSuccessfulRequests: true,
});

// APIی گشتی
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,        // ١ خولەک
  limit: 300,                 // ٣٠٠ داوا
});

// ئۆتەنتیکەیشنی هەستیار (گۆڕینی وشەی نهێنی، ٢FA)
export const sensitiveAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,                   // ٥ هەوڵ تەنها
});

// دوگمەی دەرچوونی ئەورژانسی
export const recoveryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,  // ١ کاتژمێر
  limit: 3,                   // ٣ هەوڵ تەنها
});
```

---

## 3. چوونەژوورەوە و سەرەتای کار

### 🔑 3-1. فلۆی لۆگین — ئاستەکان

```
بەکارهێنەر داخڵی ئیمەیل + وشەی نهێنی دەکات
              ↓
   سێرڤەر bcrypt.compare() دەکات
              ↓
   ┌────── mustChangePassword؟ ──────┐
   │ بەڵێ                            │ نەخێر
   ↓                                  ↓
tempToken (15خ) ← purpose:'password-change'
   ↓                      ↓
فرمی گۆڕینی          ┌── twoFactorEnabled؟ ──┐
وشەی نهێنی           │ بەڵێ                   │ نەخێر
                      ↓                        ↓
              tempToken (5خ)            issueSession()
              purpose:'2fa-pending'     → auth_token کوکی
                      ↓                 → csrf_token کوکی
              داخڵکردنی کۆدی TOTP
                      ↓
              authenticator.verify()
                      ↓
              issueSession()
```

---

### 🔐 3-2. mustChangePassword — پاراستنی کارمەندی نوێ

کاتێک ئەدمین کارمەندێکی نوێ دروست دەکات، بنکەداری پاراستنی دوو-قۆناغ بەکارهاتووە:

**قۆناغی یەکەم — لۆگینی سەرەتا:**
```typescript
// server/src/routes/auth.ts
if (employee.mustChangePassword) {
  const tempToken = jwt.sign(
    { userId: employee.id, purpose: 'password-change' },
    JWT_SECRET,
    { expiresIn: '15m' },  // تەنها ١٥ خولەک مادام دەبێت
  );
  return res.json({ requirePasswordChange: true, tempToken });
  // ❌ هیچ کوکییەک دابین ناکرێت — کارمەند هێشتا چوونەژوورەوە نەبووە
}
```

**قۆناغی دووەم — گۆڕینی وشەی نهێنی:**
```typescript
// POST /api/auth/change-initial-password
// { tempToken, newPassword }

// پشکنینی tempToken (purpose === 'password-change')
decoded = jwt.verify(tempToken, JWT_SECRET);
if (decoded.purpose !== 'password-change') {
  return res.status(401).json({ error: 'Invalid login session' });
}

// هاشکردنی وشەی نهێنی نوێ و پاکردنەوەی پاشا
const passwordHash = await bcrypt.hash(newPassword, 12);
await prisma.employee.update({
  where: { id: employee.id },
  data:  { passwordHash, mustChangePassword: false },
});

// تەنها ئێستا کوکیەکان دادەنرێن
issueSession(res, updated);
```

**تێبینی:** ئەگەر ئەو کارمەندەش ٢FA چالاکی کرد، دواتر دەبێت `tempToken`ێکی `2fa-pending` وەردەگرێت و پشکنینی TOTP پێویستە.

---

### 📱 3-3. دوو-فاکتەری ئۆتەنتیکەیشن — TOTP بە Deep Links

**تۆپۆلۆژیای TOTP:**
- کتێبخانە: `otplib@^11` (`authenticator` ئۆبجێکتی)
- ئەلگۆریزم: SHA-1 (ستانداردی RFC 6238)
- مۆهلەت: ٣٠ چرکە لە هەر کۆد
- پەنجەرە: `window: 1` — کۆدی پێشەکانی ٣٠ چ. و دواکانی ٣٠ چ. قبوڵ دەکرێن

**سازکردنی TOTP (قۆناغی یەکەم — Generate):**
```typescript
// POST /api/auth/2fa/generate (JWT پێویستە)
const secret = authenticator.generateSecret();

// دروستکردنی URL بۆ قانونی QR
const otpauthUrl = authenticator.keyuri(employee.email, 'Shahd HR', secret);
// otpauth://totp/Shahd%20HR:user@example.com?secret=BASE32SECRET&issuer=Shahd%20HR

// QR Data URL بۆ ئەپی ئۆتەنتیکاتۆر
const qrDataUrl = await QRCode.toDataURL(otpauthUrl);

// پاشەکەوتکردنی مەخفی — هێشتا چالاک نییە
await prisma.employee.update({
  where: { id: employee.id },
  data:  { twoFactorSecret: secret, twoFactorEnabled: false },
});
```

**چالاکردنی TOTP (قۆناغی دووەم — Enable):**
```typescript
// POST /api/auth/2fa/enable (JWT + CSRF پێویستە)
const ok = authenticator.verify({ token: code, secret: employee.twoFactorSecret });
if (!ok) return res.status(401).json({ error: 'Invalid verification code' });

// تەنها ئێستا TOTP کاریگەرە
await prisma.employee.update({
  data: { twoFactorEnabled: true },
});
```

**پشکنینی TOTP لە کاتی لۆگین:**
```typescript
// POST /api/auth/2fa/verify — CSRF ئازادکراوە (هێشتا کوکی نییە)
// { tempToken, code }

const ok = authenticator.verify({ token: code, secret: employee.twoFactorSecret });
if (!ok) return res.status(401).json({ error: 'Invalid verification code' });

issueSession(res, employee);  // تەنها ئێستا کوکیەکان دادەنرێن
```

---

## 4. لۆجیکی بازرگانی — گواستنەوەی شیفت

### 🔄 پلاتفۆرمی کۆتاساندنی شیفت بە چەند ئاست

سیستەمی گواستنەوەی شیفت پێویستی بە پشکنینی چەند ئاستی هەیە پێش پەسەندکردن. هیچ گواستنەوەیەک ناتوانێت ئاستێک بتاقە.

#### 📊 نەخشەی ئاستەکان

```
 کارمەند A داوای گواستنەوە دەکات
          ↓
  [PENDING_COLLEAGUE]
  کارمەند B (هاوکارە) پشکنین دەکات
  ● قبووڵ → PENDING_DEPT_HEAD
  ● ڕەتکردن → REJECTED (کۆتاڕەوشت)
          ↓
  [PENDING_DEPT_HEAD]
  سەرۆکی بەش پشکنین دەکات
  ● قبووڵ → PENDING_HR
  ● ڕەتکردن → REJECTED (کۆتاڕەوشت)
          ↓
  [PENDING_HR]
  بەڕێوەبەری HR پشکنین دەکات
  ● قبووڵ → APPROVED ✅ (گواستنەوەی فیزیکی)
  ● ڕەتکردن → REJECTED (كۆتاڕەوشت)
```

#### ⚙️ جوانکاری پیاده‌سازی

```typescript
// server/src/routes/shiftSwaps.ts
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  PENDING_COLLEAGUE: ['PENDING_DEPT_HEAD', 'REJECTED'],
  PENDING_DEPT_HEAD: ['PENDING_HR',        'REJECTED'],
  PENDING_HR:        ['APPROVED',          'REJECTED'],
  APPROVED:          [],  // حالەتی کۆتایی
  REJECTED:          [],  // حالەتی کۆتایی
};

// هیچ ئاستێک ناتوانرێت بتاقێت
const allowed = ALLOWED_TRANSITIONS[swap.status] || [];
if (!allowed.includes(status)) {
  return res.status(409).json({
    error: `Invalid transition: cannot move from ${swap.status} to ${status}`,
  });
}
```

#### 🧮 گواستنەوەی ئاتۆمی — $transaction

کاتی پەسەندکردنی کۆتایی (`APPROVED`)، هەر دوو گۆڕانکاری (گواستنەوەی شیفت + نوێکردنەوەی حالەت) دەبێت یەکجاریکانەبێت:

```typescript
if (status === 'APPROVED') {
  const result = await db.$transaction(async (tx) => {

    // a) نوێکردنەوەی حالەت بە شێوەی ئاتۆمی
    //    ئەگەر داواکە پێشتر گۆڕا (ڕکابەری)، throw دەکرێت و transaction ڕووی دەگەڕێتەوە
    const stamp = await tx.shiftSwap.updateMany({
      where: { id, status: 'PENDING_HR' },  // ← ئەم مەرجە پاسێوانی ڕکابەریی دەکات
      data:  { status: 'APPROVED' },
    });
    if (stamp.count !== 1) {
      throw new Error('STALE_SWAP_STATE');  // ← ڕوودانی ڕووگەڕاندنەوە
    }

    // b) + c) گواستنەوەی فیزیکی شیفتەکان بە SQL یەکگرتوو
    //
    // ❗ مەترسی: دوو UPDATE جیاواز دەتوانن P2002 (کۆنستریینت یۆنیک) دەستبکەن
    //           کاتێک هەر دوو شیفت لە هەمان ڕۆژن (بۆ نموونە بەیانی↔شەو).
    //           PostgreSQL کۆنستریینت یۆنیک لە کۆتای هەموو دەرانی پشکنینی دەکات،
    //           بۆیە یەک UPDATE بۆ هەر دوو ڕیز مەسەلەکە چارەسەر دەکات.
    await tx.$executeRaw`
      UPDATE "Shift"
      SET "employeeId" = CASE
        WHEN id = ${requestedShiftId} THEN ${targetEmployeeId}::text
        WHEN id = ${targetShiftId}    THEN ${requesterId}::text
      END,
      "updatedAt" = NOW()
      WHERE id IN (${requestedShiftId}, ${targetShiftId})
        AND "tenantId" = ${tenantId}
    `;

    return tx.shiftSwap.findFirst({ where: { id }, include: { ... } });
  });

  return res.json(result);
}
```

**ئەمنییەتی ئاستەی کارمەندی ئامانج (`respond-colleague`):**
```typescript
// PATCH /api/shift-swaps/:id/respond-colleague
// تەنها کارمەندی ئامانج دەتوانێت بەڕێوەببات
if (swap.targetEmployeeId !== req.user.id) {
  return res.status(403).json({ error: 'Only the targeted colleague can respond' });
}
// تەنها دەتوانێت بۆ ئەو داواکانە بیکات کە هێشتا PENDING_COLLEAGUE ن
if (swap.status !== 'PENDING_COLLEAGUE') {
  return res.status(409).json({ error: `Current status: ${swap.status}` });
}
```

---

## 5. باکئەپی خودکار

### 🕐 5-1. بەرنامەی Cron — هەموو ڕۆژێک کاتژمێر ٢ی بەیانی

```typescript
// server/src/services/backupScheduler.ts
import cron from 'node-cron';

export function startBackupScheduler() {
  ensureBackupsDirExists();
  
  cron.schedule('0 2 * * *', runScheduledBackup, {
    timezone: 'UTC',
  });
  //            │ │ │ │ └── ڕۆژی هەفتە (هەموو ڕۆژێک)
  //            │ │ │ └──── مانگ (هەموو مانگێک)
  //            │ │ └────── ڕۆژی مانگ (هەموو ڕۆژێک)
  //            │ └──────── کاتژمێر ٢ی بەیانی UTC
  //            └────────── خولەک ٠ (سەرکاتی کاتژمێر ٢)

  console.log('[backup-scheduler] Automatic daily backup scheduled at 02:00 UTC.');
}
```

**کاتی سەرەتای سێرڤەر** (`server/src/index.ts`):
```typescript
app.listen(PORT, () => {
  console.log(`✅ HRIS API server running on http://localhost:${PORT}`);
  startBackupScheduler();  // ← خودکارانە دەستپێدەکات
});
```

---

### 📁 5-2. شێوەی فایلی باکئەپ

```
server/
└── backups/
    ├── auto_main-system_2025-04-23T02-00-00-000Z.json   ← خودکار
    ├── auto_main-system_2025-04-22T02-00-00-000Z.json   ← خودکار
    └── ...
```

**ناوی فایلی خودکار:** `auto_{slug}_{ISO-timestamp}.json`

**ناوەڕۆکی JSON:**
```json
{
  "meta": {
    "version": 1,
    "tenantId": "cmxxx...",
    "exportedAt": "2025-04-23T02:00:00.000Z",
    "exportedBy": "scheduled",
    "counts": { "employees": 45, "payroll": 90, ... }
  },
  "data": {
    "departments": [...],
    "employees": [...],
    "attendance": [...],
    "payroll": [...],
    "leaves": [...],
    "shifts": [...],
    ...17 خشتە
  }
}
```

---

### 🗑️ 5-3. سیاسەتی سڕینەوەی خودکار — ٣٠ ڕۆژ

```typescript
async function cleanupOldBackups() {
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const files = fs.readdirSync(BACKUPS_DIR);

  for (const file of files) {
    if (!file.endsWith('.json')) continue;

    const filePath = path.join(BACKUPS_DIR, file);
    const stat = fs.statSync(filePath);

    if (now - stat.mtimeMs > THIRTY_DAYS_MS) {
      fs.unlinkSync(filePath);
      console.log(`[backup-scheduler] Deleted old backup: ${file}`);
    }
  }
}
```

**جەرەیانی کارکردن:**
```
٢:٠٠ AM UTC
  ↓
runScheduledBackup()
  ├─ هاوردەکردنی هەموو تینانتەکانی چالاک (isActive: true)
  ├─ بۆ هەر تینانتێک:
  │    └─ generateBackupPayload(tenantId, 'scheduled')
  │         ↳ findMany بۆ هەر ١٧ خشتە
  │    └─ writeFileSync بۆ server/backups/
  └─ cleanupOldBackups()
       ↳ سڕینەوەی هەر فایلێک کە زیاتر لە ٣٠ ڕۆژ کۆنترە
```

---

### 🌐 5-4. ڕووتەکانی API بۆ باکئەپ

```
GET  /api/backup/export                → داگرتنی باکئەپ بۆ براوزەر (دەستی)
GET  /api/backup/list                  → لیستی فایلە پاراستراوەکان (خودکار + دەستی)
GET  /api/backup/download/:filename    → داگرتنی فایلێکی تایبەت
POST /api/backup/import                → گەڕاندنەوەی باکئەپ (داواکەری مەترسیدار)
```

هەموو ڕووتەکان بەرگری `requireAdmin` دەکەن.

---

## 6. دوگمەی بەدواچووندانی ئەورژانسی

### ⚡ "Kill Switch" — پاراستنی دژبەکاریەکانی ئەورژانسی

سیستەم **حالەتی پاراستن (Maintenance Mode)** هەیە کە یەک Admin دەتوانێت هەموو API دابگرێت.

---

### 🏗️ 6-1. کەیش لە Dabase — SystemSettings

```prisma
model SystemSettings {
  id                String   @id @default("global")  // تەنها یەک ڕیز هەمیشە
  isMaintenanceMode Boolean  @default(false)
  updatedAt         DateTime @updatedAt
  updatedBy         String?
}
```

---

### 💾 6-2. کاش لە بیر — بەبێ داواکاری زیاتر بۆ داتابەیس

```typescript
// server/src/middleware/maintenance.ts
let cached = { value: false, expiresAt: 0 };
const TTL_MS = 5_000;  // کاش ٥ چرکە

export async function getMaintenanceMode(): Promise<boolean> {
  const now = Date.now();
  if (now < cached.expiresAt) return cached.value;  // ← لە کاش وەردەگیرێت

  const v = await readFlag();  // تەنها هەر ٥ چرکەیەک داتابەیس تێدەپەڕێت
  cached = { value: v, expiresAt: now + TTL_MS };
  return v;
}

export function invalidateMaintenanceCache() {
  cached = { value: cached.value, expiresAt: 0 };  // ← دواتر تازەکاری فوری
}
```

---

### 🚧 6-3. لایەری میانی — maintenanceGuard

```typescript
// server/src/middleware/maintenance.ts
export async function maintenanceGuard(req, res, next) {
  if (isExempt(req.path)) return next();  // ڕووتەکانی ئازادکراو تێدەگەڕێن

  const on = await getMaintenanceMode();
  if (!on) return next();

  return res.status(503).json({
    maintenance: true,
    error: 'System is under maintenance',
  });
}
```

**ڕووتەکانی ئازادکراو — هەرگیز نابەستێنرێن:**
```typescript
const EXEMPT_PREFIXES = [
  '/api/auth/login',                  // Admin دەتوانێت بچێتە ژوورەوە
  '/api/auth/2fa/verify',             // قۆناغی ٢ی لۆگین
  '/api/auth/change-initial-password',// گۆڕینی وشەی نهێنی
  '/api/auth/super-admin-recovery',   // دەرچوونی ئەورژانسی
  '/api/auth/me',                     // براوزەر دەزانێت لۆگینكراوە یان نا
  '/api/auth/logout',                 // دەبێت بتوانێت دەرچێت
  '/api/csrf-token',                  // براوزەر پێویستیەتی
  '/api/system/maintenance',          // تۆگڵی خۆی
];
```

---

### 📺 6-4. پشکنینی پێشەکەوت — Maintenance Interceptor

کاتێک سێرڤەر `503 + { maintenance: true }` دەگەڕێنێتەوە، پێشەکەوت خۆکار بە پشکنینی گلۆبال دەگرێتەوە:

```typescript
// src/services/api.ts
async function detectMaintenance(res: Response): Promise<boolean> {
  if (res.status !== 503) return false;
  try {
    const body = await res.clone().json();
    if (body && body.maintenance === true) {
      maintenanceStore.set(true);  // ← ئاگادارکردنەوەی گلۆبال ستەیت
      return true;
    }
  } catch { /* JSON نییە */ }
  return false;
}
```

```typescript
// src/App.tsx — گوێگری گلۆبال
if (isMaintenance) {
  return <MaintenanceScreen />;  // ← هەموو UI دادەبەستێت
}
```

---

### 🔑 6-5. دەرچوونی ئەورژانسی — Recovery Endpoint

ئەگەر Admin بخات ئەوەتا هیچ Admin لۆگین ناکات، سیستەمی `RECOVERY_KEY` هەیە:

```
POST /api/auth/super-admin-recovery
Headers: { x-recovery-key: <RECOVERY_KEY_ENV_VAR> }

Rate Limit: 3 هەوڵ لە هەر کاتژمێرێکدا (دژ بە بروتفۆرس)
```

---

## 📌 خولاصەی ئەمنییەت

```
┌─────────────────────────────────────────────────────────────────┐
│                    چینی ئەمنییەت                                 │
├─────────────────────────────────────────────────────────────────┤
│  چین ١: Rate Limiting        ─── دژ بە بروتفۆرس                │
│  چین ٢: CSRF Protection      ─── دژ بە کراس-سایت داواکاری       │
│  چین ٣: httpOnly JWT Cookie  ─── دژ بە XSS دزراندنی تۆکێن      │
│  چین ٤: bcrypt Hashing       ─── وشەی نهێنی هیچکات خاو نییە    │
│  چین ٥: TOTP 2FA            ─── دەست دانی دووەم                │
│  چین ٦: Audit Logs          ─── تۆمارکردنی هەموو گۆڕانکاری     │
│  چین ٧: Maintenance Guard   ─── دوگمەی ئەورژانسی               │
│  چین ٨: Prisma $transaction ─── ئاتۆمیتی داتابەیس               │
└─────────────────────────────────────────────────────────────────┘
```

---

*بەڵگەنامەی ئەمە دروستکراوە بۆ تیمی تەکنیکی بۆ تێگەیشتنی ئەرکی ناوخۆیی سیستەم. دوای هەر گۆڕانکارییەکی گرینگ دەبێت نوێبکرێتەوە.*
