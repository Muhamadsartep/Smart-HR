import { Request, Response, NextFunction } from 'express';
import prisma from '../prisma.js';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Audit Middleware
 *
 * Captures sensitive entity mutations (POST / PUT / PATCH / DELETE) and
 * persists an immutable AuditLog row with:
 *   - who   (req.user.id, email, tenantId)
 *   - what  (entityName, entityId, action, oldValues, newValues)
 *   - where (req.ip, user-agent, method, path)
 *   - when  (createdAt)
 *
 * Design principles:
 *   • Non-invasive — attached as router.use(); existing handlers untouched.
 *   • Tenant-safe — derives tenantId strictly from req.user.tenantId.
 *   • Best-effort — failures NEVER break the underlying request.
 *   • Read-skipping — GET / HEAD / OPTIONS short-circuit immediately.
 *   • State diffing — fetches old state BEFORE handler for UPDATE / DELETE,
 *     captures new state from the JSON response body for CREATE / UPDATE.
 * ─────────────────────────────────────────────────────────────────────────────
 */

type EntityName = 'Employee' | 'Payroll' | 'Leave';

/** Map entityName → Prisma model accessor for old-state lookup. */
const ENTITY_MODEL: Record<EntityName, (id: string, tenantId: string) => Promise<any>> = {
  Employee: (id, tenantId) =>
    prisma.employee.findFirst({ where: { id, tenantId } }),
  Payroll: (id, tenantId) =>
    prisma.payroll.findFirst({ where: { id, tenantId } }),
  Leave: (id, tenantId) =>
    prisma.leave.findFirst({ where: { id, tenantId } }),
};

/**
 * Keys whose values must NEVER be persisted into AuditLog JSON.
 * Compared case-insensitively against every key during deep redaction.
 */
const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'accesstoken',
  'refreshtoken',
  'jwt',
  'secret',
  'apikey',
  'authorization',
  'cookie',
  'setcookie',
]);

/** Recursively deep-clone via JSON, then strip sensitive keys at every level. */
function sanitize(obj: any): any {
  if (obj == null || typeof obj !== 'object') return obj;
  let plain: any;
  try {
    plain = JSON.parse(JSON.stringify(obj));
  } catch {
    return null;
  }
  const walk = (node: any): void => {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    for (const key of Object.keys(node)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        delete node[key];
      } else {
        walk(node[key]);
      }
    }
  };
  walk(plain);
  return plain;
}

/**
 * Express's router.use() runs BEFORE route param binding, so req.params.id is
 * unbound here. Manually extract the leading id-like segment from the path so
 * that DELETE / PATCH / PUT can fetch oldValues correctly.
 *
 * Matches a CUID, CUID2, UUID, or 12-32 char alphanumeric token sitting as
 * the first non-empty segment of the URL (e.g. "/abc123...", "/abc123/status").
 */
function extractIdFromPath(path: string): string | undefined {
  if (!path) return undefined;
  const cleaned = path.split('?')[0];
  const segments = cleaned.split('/').filter(Boolean);
  if (segments.length === 0) return undefined;
  const first = segments[0];
  // Exclude known sub-resource action words used by these routers
  const ACTION_WORDS = new Set([
    'calculate', 'process-all', 'archive', 'restore',
    'avatar', 'role', 'page-access', 'status',
  ]);
  if (ACTION_WORDS.has(first)) return undefined;
  if (/^[A-Za-z0-9_-]{12,40}$/.test(first)) return first;
  return undefined;
}

/** Derive AuditAction from HTTP verb. */
function actionFor(method: string): 'CREATE' | 'UPDATE' | 'DELETE' | null {
  const m = method.toUpperCase();
  if (m === 'POST') return 'CREATE';
  if (m === 'PUT' || m === 'PATCH') return 'UPDATE';
  if (m === 'DELETE') return 'DELETE';
  return null;
}

export function auditMiddleware(entityName: EntityName) {
  return async (req: Request, res: Response, next: NextFunction) => {
    // 1. Fast skip for non-mutations
    const action = actionFor(req.method);
    if (!action) return next();

    // 2. Require an authenticated user (auth middleware runs first globally)
    if (!req.user?.tenantId) return next();

    const tenantId = req.user.tenantId;
    // `req.params.id` is NOT bound inside `router.use(...)` (param parsing
    // happens later, in the matched route handler). Parse it from the path
    // ourselves so UPDATE / DELETE can prefetch old state reliably.
    const entityIdParam =
      (req.params?.id as string | undefined) ||
      extractIdFromPath(req.path) ||
      undefined;

    // 3. Snapshot old state for UPDATE / DELETE
    let oldValues: any = null;
    if ((action === 'UPDATE' || action === 'DELETE') && entityIdParam) {
      try {
        const fetched = await ENTITY_MODEL[entityName](entityIdParam, tenantId);
        if (fetched) oldValues = sanitize(fetched);
      } catch {
        /* never break the request because of audit prefetch */
      }
    }

    // 4. Intercept the response body to capture newValues
    let capturedBody: any = null;
    const originalJson = res.json.bind(res);
    res.json = (body: any) => {
      capturedBody = body;
      return originalJson(body);
    };

    // 5. After the response is sent, write the audit row (best-effort)
    res.on('finish', () => {
      // Only log successful mutations
      if (res.statusCode < 200 || res.statusCode >= 300) return;

      let newValues: any = null;
      let entityId: string | null = entityIdParam ?? null;

      if (action !== 'DELETE' && capturedBody && typeof capturedBody === 'object') {
        newValues = sanitize(capturedBody);
        // If the response body has an id and we don't have one from params, use it
        if (!entityId && newValues?.id && typeof newValues.id === 'string') {
          entityId = newValues.id;
        }
      }

      // Fire-and-forget; never await inside the response cycle.
      prisma.auditLog
        .create({
          data: {
            tenantId,
            userId: req.user.id,
            userEmail: req.user.email ?? null,
            action,
            entityName,
            entityId,
            oldValues: oldValues ?? undefined,
            newValues: newValues ?? undefined,
            ipAddress: (req.ip || req.socket?.remoteAddress || '').toString().slice(0, 64),
            userAgent: (req.headers['user-agent'] || '').toString().slice(0, 512),
            method: req.method,
            path: req.originalUrl?.slice(0, 500) ?? null,
            statusCode: res.statusCode,
          },
        })
        .catch(err => {
          // eslint-disable-next-line no-console
          console.error('[audit] failed to persist log:', err?.message || err);
        });
    });

    next();
  };
}

export default auditMiddleware;
