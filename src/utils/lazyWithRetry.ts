import { lazy, ComponentType } from 'react';

export default function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  retries = 2,
): ReturnType<typeof lazy> {
  return lazy(() => retryImport(factory, retries));
}

async function retryImport<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  retries: number,
): Promise<{ default: T }> {
  try {
    const component = await factory();
    // Clear the reload flag on successful load
    sessionStorage.removeItem('chunk_reloaded');
    return component;
  } catch (err: any) {
    if (retries <= 0) {
      const msg = err.message?.toLowerCase() || '';
      const isChunkLoadError = 
        err.name === 'ChunkLoadError' ||
        msg.includes('loading chunk') ||
        msg.includes('loading css chunk') ||
        msg.includes('dynamically imported module') ||
        msg.includes('importing a module script failed') ||
        msg.includes('failed to fetch');

      if (isChunkLoadError) {
        const hasReloaded = sessionStorage.getItem('chunk_reloaded');
        if (!hasReloaded) {
          sessionStorage.setItem('chunk_reloaded', 'true');
          window.location.reload();
          // Return a non-resolving promise to suspend rendering during reload
          return new Promise(() => {});
        }
      }
      throw err;
    }
    await new Promise(r => setTimeout(r, 800));
    return retryImport(factory, retries - 1);
  }
}
