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
    return await factory();
  } catch (err) {
    if (retries <= 0) throw err;
    await new Promise(r => setTimeout(r, 800));
    return retryImport(factory, retries - 1);
  }
}
