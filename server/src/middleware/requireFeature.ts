import { Request, Response, NextFunction } from 'express';
import prisma from '../prisma.js';
import { DEFAULT_ENABLED_FEATURES, ensureSchoolTransportSchema } from '../lib/ensureSchoolTransport.js';

let cachedFeatures: string[] | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 5_000;

export function invalidateFeatureCache(): void {
  cachedFeatures = null;
  cachedAt = 0;
}

export async function getEnabledFeatures(): Promise<string[]> {
  const now = Date.now();
  if (cachedFeatures !== null && now - cachedAt < CACHE_TTL_MS) {
    return cachedFeatures;
  }

  await ensureSchoolTransportSchema();
  const row = await prisma.systemSettings.findUnique({
    where: { id: 'global' },
    select: { enabledFeatures: true },
  });

  const features = row?.enabledFeatures ?? DEFAULT_ENABLED_FEATURES;
  cachedFeatures = [...features];
  cachedAt = now;
  return cachedFeatures;
}

export function requireFeature(featureKey: string) {
  return async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const enabled = await getEnabledFeatures();
      if (!enabled.includes(featureKey)) {
        return res.status(403).json({
          error: 'This module is not enabled in your subscription.',
          code: 'FEATURE_DISABLED',
          feature: featureKey,
        });
      }
      return next();
    } catch (err) {
      console.error('requireFeature error:', err);
      return res.status(500).json({ error: 'Failed to verify module access' });
    }
  };
}
