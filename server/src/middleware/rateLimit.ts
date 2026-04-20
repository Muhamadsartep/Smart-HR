import rateLimit from 'express-rate-limit';

/**
 * Strict limiter for the login endpoint — protects against brute force.
 * 10 attempts per 15 minutes per IP.
 */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again in 15 minutes.' },
  skipSuccessfulRequests: true,
});

/**
 * Generic API limiter — applied to every authenticated request.
 * 300 requests per minute per IP — generous enough for normal UI bursts but stops abuse.
 */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and try again shortly.' },
});

/**
 * Stricter limiter for password / sensitive auth flows.
 * 5 requests per 15 minutes per IP.
 */
export const sensitiveAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many sensitive auth attempts. Please try again later.' },
});
