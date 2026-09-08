import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';

/**
 * Schema-based payload validator using Zod.
 * Replaces the parsed body with the typed/sanitised result, so handlers
 * never touch raw req.body again.
 *
 *   router.post('/', validate(loginSchema), handler);
 */
export function validate(schema: ZodSchema, source: 'body' | 'query' | 'params' = 'body') {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = schema.parse((req as any)[source]);
      (req as any)[source] = parsed;
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const issues = (err as any).issues ?? (err as any).errors ?? [];
        console.error(`[VALIDATION ERROR] on ${req.method} ${req.url}:`, JSON.stringify(issues, null, 2));
        return res.status(400).json({
          error: 'Invalid request payload',
          details: issues.map((e: any) => ({
            path: Array.isArray(e.path) ? e.path.join('.') : String(e.path ?? ''),
            message: e.message,
            code: e.code })) });
      }
      return res.status(400).json({ error: 'Invalid request payload' });
    }
  };
}
