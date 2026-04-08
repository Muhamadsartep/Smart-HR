const BASE_DOMAINS = [
  'localhost',
  'replit.dev',
  'replit.app',
  'repl.co',
  'kalar-hr.com',
];

export function getTenantSlugFromUrl(): string | null {
  const hostname = window.location.hostname;

  if (!hostname || hostname === 'localhost') return null;

  const parts = hostname.split('.');

  if (parts.length < 2) return null;

  for (const base of BASE_DOMAINS) {
    const baseParts = base.split('.');
    const baseLen = baseParts.length;

    if (parts.length <= baseLen) continue;

    const tail = parts.slice(parts.length - baseLen).join('.');
    if (tail !== base) continue;

    const candidate = parts[parts.length - baseLen - 1];

    if (candidate && !/^\d+$/.test(candidate)) {
      return candidate.toLowerCase();
    }
  }

  return null;
}
