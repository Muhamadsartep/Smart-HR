/**
 * Central API service for Hospital HR System
 * All frontend-to-backend communication goes through here.
 *
 * Auth model:
 *   - JWT lives in an httpOnly cookie set by the server (invisible to JS).
 *   - Every request sends `credentials: 'include'` so the cookie travels.
 *   - State-changing requests echo the `csrf_token` cookie value back as the
 *     `X-CSRF-Token` header (double-submit CSRF protection).
 */

import { maintenanceStore } from './maintenanceStore';
import { sessionStore } from './sessionStore';

/**
 * Resolve the API base URL at runtime:
 * Use the value baked in at build time via VITE_API_BASE_URL (= '/api').
 * A relative path lets every device hit the server on the same origin that
 * served the HTML page — no localhost confusion, no CORS issues, no port mismatches.
 */
const API_BASE: string = import.meta.env.VITE_API_BASE_URL || '/api';


// ─────────────────────────────────────────────────
// Global Fetch Interceptor
// ─────────────────────────────────────────────────
export function getStoredAuthToken(): string | null {
  try {
    return localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token');
  } catch {
    return null;
  }
}

export function clearStoredAuthToken(): void {
  try {
    localStorage.removeItem('auth_token');
    sessionStorage.removeItem('auth_token');
  } catch {
    /* non-fatal */
  }
}

const originalFetch = window.fetch;
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  let urlStr = '';
  if (typeof input === 'string') urlStr = input;
  else if (input instanceof URL) urlStr = input.toString();
  else if (input instanceof Request) urlStr = input.url;

  // Intercept requests to our API or relative paths (except isolated /api/parent portal)
  const isParentContext =
    urlStr.includes('/api/parent') ||
    (typeof window !== 'undefined' && window.location.pathname.startsWith('/parent'));
  if (!isParentContext && (urlStr.startsWith('http') ? (urlStr.includes(window.location.hostname) || urlStr.includes('localhost') || (API_BASE && urlStr.startsWith(API_BASE))) : true)) {
    const token = getStoredAuthToken();
    const newHeaders = new Headers(init?.headers || (input instanceof Request ? input.headers : {}));
    
    if (token && !newHeaders.has('Authorization')) {
      newHeaders.set('Authorization', `Bearer ${token}`);
    }

    const modifiedInit: RequestInit = {
      ...init,
      headers: newHeaders,
    };

    const response = await originalFetch(input, modifiedInit);
    
    if (response.status === 401) {
      sessionStore.signalExpired();
    } else if (response.status === 403) {
      sessionStore.signalForbidden();
    }
    
    return response;
  }

  return originalFetch(input, init);
};

const CSRF_COOKIE_NAME = 'csrf_token';
const CSRF_HEADER_NAME = 'X-CSRF-Token';
const CSRF_LS_KEY = '__csrf_token__';
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Inspect a response for the kill-switch signal. Any 503 with
 * `{ maintenance: true }` flips the global store, which causes App.tsx
 * to unmount the app and render <MaintenanceScreen />. Cloned so the
 * caller can still consume the body normally.
 */
async function detectMaintenance(res: Response): Promise<boolean> {
  if (res.status !== 503) return false;
  try {
    const body = await res.clone().json();
    if (body && body.maintenance === true) {
      maintenanceStore.set(true);
      return true;
    }
  } catch { /* not JSON — ignore */ }
  return false;
}

// ─────────────────────────────────────────────────
// CSRF token helpers
// ─────────────────────────────────────────────────

/** Read a cookie value by name from `document.cookie`. */
function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split(';')
    .map(c => c.trim())
    .find(c => c.startsWith(`${name}=`));
  if (match) return decodeURIComponent(match.slice(name.length + 1));
  return localStorage.getItem(CSRF_LS_KEY);
}

/** Evict a stale/mismatched CSRF token so the next mutationHeaders() call
 *  will fetch a fresh one from /api/csrf-token. */
function clearStaleCsrfToken(): void {
  try { localStorage.removeItem(CSRF_LS_KEY); } catch { /* noop */ }
}

/**
 * Ensure a CSRF token cookie exists, fetching one from /api/csrf-token if not.
 * Called once at app boot AND lazily before any mutating request to recover
 * after the cookie expires or is cleared (e.g. after logout).
 */
let csrfPrimePromise: Promise<void> | null = null;
export async function primeCsrfToken(): Promise<void> {
  if (readCookie(CSRF_COOKIE_NAME)) return;
  if (csrfPrimePromise) return csrfPrimePromise;
  const token = getStoredAuthToken();
  const headers: Record<string, string> = { 'Bypass-Tunnel-Reminder': 'true' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  csrfPrimePromise = fetch(`${API_BASE}/csrf-token`, {
    method: 'GET',
    headers,
    credentials: 'include',
  })
    .then(async (res) => {
      // Try to read the token from the response body first (works in all environments)
      try {
        const body = await res.clone().json();
        const tok: string | undefined = body?.csrfToken || body?.token || body?.csrf_token;
        if (tok) {
          localStorage.setItem(CSRF_LS_KEY, tok);
          return;
        }
      } catch { /* not JSON */ }
      // Fall back to reading the cookie (browser environment)
      const fromCookie = readCookie(CSRF_COOKIE_NAME);
      if (fromCookie) localStorage.setItem(CSRF_LS_KEY, fromCookie);
    })
    .catch(() => { /* non-fatal — will retry next mutation */ })
    .finally(() => {
      csrfPrimePromise = null;
    });
  return csrfPrimePromise;
}

/** Build the headers a mutating request needs (CSRF). */
async function mutationHeaders(): Promise<Record<string, string>> {
  await primeCsrfToken();
  const csrf = readCookie(CSRF_COOKIE_NAME);
  if (!csrf) {
    // No token available even after priming — nothing to attach.
    // The server will respond 403 CSRF_MISSING and the retry logic in
    // request() will handle it.
    return {};
  }
  return { [CSRF_HEADER_NAME]: csrf };
}

// ─────────────────────────────────────────────────
// Kurdish (Sorani) translation of common API errors.
// Used by `buildApiError` so every caller — including React Query
// onError handlers and try/catch blocks — sees a friendly, localised
// message instead of an English HTTP detail.
// ─────────────────────────────────────────────────
const KU_ERROR_MAP: Record<string, string> = {
  // Dynamic error handled in translateError: 'Payroll cannot be processed before the Xth of the selected month.'
  'Network Error':
    'کێشە لە هێڵی ئینتەرنێت هەیە.',
  'Failed to fetch':
    'کێشە لە هێڵی ئینتەرنێت هەیە.',
  'Unauthorized':
    'دەسەڵاتت نییە بۆ ئەم کارە.',
  'Authentication required.':
    'پێویستە سەرەتا بچیتە ژوورەوە.',
  'Forbidden':
    'دەسەڵاتت نییە بۆ ئەم کارە.',
  'This request was already updated by someone else. Please refresh.':
    'ئەم داواکارییە پێشتر لەلایەن کەسێکی ترەوە نوێکراوەتەوە. تکایە پەڕەکە نوێ بکەرەوە.',
  'Cannot complete swap: one or both shifts have been manually reassigned or deleted.':
    'ناتوانرێت گۆڕینەوەکە ئەنجام بدرێت: یەکێک یان هەردوو شیفتەکە دەستکاری کراون یان سڕدراونەتەوە.',
  'Cannot complete swap: target employee is already scheduled on that date.':
    'ناتوانرێت گۆڕینەوەکە ئەنجام بدرێت: کارمەندی داواکراو پێشتر شیفتی هەیە لەم بەروارەدا.',
  'One or more shifts are already part of a pending swap request.':
    'یەکێک یان هەردوو شیفتەکە پێشتر لە داواکارییەکی هەڵپەسێردراودان.',
  'This shift does not belong to you':
    'ئەم شیفتە موڵکی تۆ نییە.',
  'The target shift does not belong to the target employee':
    'شیفتی داواکراو موڵکی ئەو کارمەندە نییە.',
  'You cannot approve or reject your own shift swap request.':
    'ناتوانیت داواکاری گۆڕینەوەی شیفتی خۆت پەسەند یان ڕەت بکەیتەوە.',

  // ── Attendance: punching in and out ──────────────────────────────────────
  // Everything a worker can trigger from the clock button. These reach a
  // toast on a Kurdish-only screen, so none of them may stay in English.
  'Already clocked in today':
    'ئەمڕۆ پێشتر پەنچەت لێداوە',
  'Already clocked out':
    'پێشتر کۆتاییت بە دەوام هێناوە',
  'No clock-in record':
    'هیچ تۆمارێکی دەستپێکردنی دەوام نییە',
  'Already on a break':
    'پێشتر لە پشوودایت',
  'Not currently on a break':
    'ئێستا لە پشوودا نیت',
  'Authentication required':
    'پێویستە سەرەتا بچیتە ژوورەوە.',

  // ── Attendance: geofence ─────────────────────────────────────────────────
  'GPS coordinates required':
    'پێویستە شوێنی جوگرافی (GPS) دیاری بکەیت',
  'Invalid GPS coordinates':
    'شوێنی جوگرافی (GPS) نادروستە',
  'Distance exceeds allowed site radius. Check-in blocked.':
    'لە دەرەوەی بازنەی ڕێگەپێدراوی شوێنی کارەکەتیت. ناتوانیت پەنچە لێبدەیت.',

  // ── Attendance: offline queue flush ──────────────────────────────────────
  // The server refused the tap time the device recorded while it was offline.
  'offlineTimestamp cannot be in the future':
    'کاتی تۆمارکراوی ئامێرەکە لە داهاتوودایە و پەسەند ناکرێت',
  'offlineTimestamp is older than 24 hours':
    'کاتی تۆمارکراوی ئامێرەکە لە ٢٤ کاتژمێر کۆنترە و پەسەند ناکرێت',
  'offlineTimestamp is not a valid date':
    'کاتی تۆمارکراوی ئامێرەکە دروست نییە',
  'offlineTimestamp must be an ISO date string':
    'فۆرماتی کاتی تۆمارکراوی ئامێرەکە هەڵەیە',

  // ── Attendance: punch could not be saved ─────────────────────────────────
  'Failed to record clock-in':
    'تۆمارکردنی دەستپێکردنی دەوام سەرکەوتوو نەبوو',
  'Failed to record clock-out':
    'تۆمارکردنی کۆتایی دەوام سەرکەوتوو نەبوو',
  'Failed to start break':
    'دەستپێکردنی پشوو سەرکەوتوو نەبوو',
  'Failed to resume shift':
    'گەڕانەوە بۆ دەوام سەرکەوتوو نەبوو',

  // ── Attendance: HR records and settings ──────────────────────────────────
  'Attendance record not found':
    'تۆماری ئامادەبوون نەدۆزرایەوە',
  'employeeId and date are required':
    'پێویستە کارمەند و بەروار دیاری بکرێن',
  'employeeId is required':
    'پێویستە کارمەند دیاری بکرێت',
  'Forbidden: you may only view your own attendance history':
    'تەنها دەتوانیت مێژووی ئامادەبوونی خۆت ببینیت.',
  'Invalid date parameter':
    'بەرواری داواکراو نادروستە',
  'Invalid startDate parameter':
    'بەرواری دەستپێک نادروستە',
  'Invalid endDate parameter':
    'بەرواری کۆتایی نادروستە',
  'Department ID is required':
    'پێویستە بەش دیاری بکرێت',
  'Department head has no department assigned':
    'بەڕێوەبەری بەش هیچ بەشێکی پێ نەدراوە',
  'Failed to fetch attendance records':
    'هێنانی تۆمارەکانی ئامادەبوون سەرکەوتوو نەبوو',
  'Failed to fetch attendance history':
    'هێنانی مێژووی ئامادەبوون سەرکەوتوو نەبوو',
  'Failed to fetch today stats':
    'هێنانی ئاماری ئەمڕۆ سەرکەوتوو نەبوو',
  'Failed to fetch geofence settings':
    'هێنانی ڕێکخستنەکانی جیۆفێنس سەرکەوتوو نەبوو',
  'Failed to fetch automation settings':
    'هێنانی ڕێکخستنەکانی ئۆتۆماتیکی دەوام سەرکەوتوو نەبوو',
  'Failed to save automation settings':
    'پاشەکەوتکردنی ڕێکخستنەکانی ئۆتۆماتیکی دەوام سەرکەوتوو نەبوو',
  'Failed to create attendance record':
    'دروستکردنی تۆماری ئامادەبوون سەرکەوتوو نەبوو',
  'Failed to update attendance record':
    'نوێکردنەوەی تۆماری ئامادەبوون سەرکەوتوو نەبوو',
  'Failed to delete attendance record':
    'سڕینەوەی تۆماری ئامادەبوون سەرکەوتوو نەبوو',
  'Biometric Enroll ID already in use — please use a different ID':
    'ئەم ژمارەی پەنجەمۆرە پێشتر بۆ کارمەندێکی تر تۆمارکراوە',
};

function translateError(raw: string | undefined, status: number): string {
  if (raw && KU_ERROR_MAP[raw]) return KU_ERROR_MAP[raw];
  
  if (raw) {
    const payrollEarlyMatch = raw.match(/Payroll cannot be processed before the (\d+)th of the selected month\./);
    if (payrollEarlyMatch) {
      return `ناتوانیت مووچە سەیڤ بکەیت پێش ڕۆژی ${payrollEarlyMatch[1]}ی مانگی هەڵبژێردراو.`;
    }
  }

  if (status === 401) return KU_ERROR_MAP['Unauthorized'];
  if (status === 403) return KU_ERROR_MAP['Forbidden'];
  if (status === 0) return KU_ERROR_MAP['Network Error'];
  if (raw && raw.toLowerCase().startsWith('forbidden')) return KU_ERROR_MAP['Forbidden'];
  if (raw && raw.toLowerCase().startsWith('unauthorized')) return KU_ERROR_MAP['Unauthorized'];
  return raw || `HTTP ${status}`;
}

/** Field-level validation issue returned by the server's Zod middleware. */
export interface ApiFieldIssue {
  path: string;
  message: string;
  code?: string;
}

/**
 * Error subclass thrown by `request` / `requestFormData`.
 * Carries the HTTP status and (when present) the Zod `details` array so
 * forms can surface field-level errors under the right inputs.
 */
export class ApiError extends Error {
  status: number;
  details: ApiFieldIssue[];
  rawMessage: string;
  code?: string;
  data?: any;
  constructor(
    message: string,
    status: number,
    details: ApiFieldIssue[],
    raw: string,
    code?: string,
    data?: any,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
    this.rawMessage = raw;
    this.code = code;
    this.data = data;
  }
}

/** Response body shape for CSRF errors (code field from csrf.ts). */
type CsrfErrorCode = 'CSRF_MISSING' | 'CSRF_INVALID';

async function buildApiError(res: Response): Promise<ApiError & { csrfError?: CsrfErrorCode }> {
  let raw = '';
  let code: string | undefined;
  let details: ApiFieldIssue[] = [];
  let parsedBody: any = null;
  try {
    parsedBody = await res.json();
    raw = parsedBody?.error || parsedBody?.message || '';
    code = parsedBody?.code;
    if (Array.isArray(parsedBody?.details)) details = parsedBody.details;
  } catch {
    /* non-JSON body */
  }
  // Signal session expiry globally so AuthContext can clear state and
  // redirect to /login. De-bounced inside sessionStore — safe to call on
  // every 401, including concurrent inflight requests.
  const isParentRoute =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/parent');
  if (!isParentRoute) {
    if (res.status === 401) {
      sessionStore.signalExpired();
    } else if (res.status === 403) {
      // CSRF errors are recoverable (stale token) — do NOT treat them as a
      // permission-denied event. The retry logic in request() handles them.
      const isCsrfError = code === 'CSRF_MISSING' || code === 'CSRF_INVALID';
      if (!isCsrfError) {
        sessionStore.signalForbidden();
      }
    }
  }
  const err = new ApiError(
    translateError(raw, res.status),
    res.status,
    details,
    raw || `HTTP ${res.status}`,
    code,
    parsedBody,
  ) as ApiError & { csrfError?: CsrfErrorCode };
  if (code === 'CSRF_MISSING' || code === 'CSRF_INVALID') {
    err.csrfError = code as CsrfErrorCode;
  }
  return err;
}

// ─────────────────────────────────────────────────
// Generic fetch helper
// ─────────────────────────────────────────────────
export async function request<T>(
  path: string,
  options: RequestInit = {},
  /** @internal — set to true on the automatic CSRF-retry to prevent infinite loops */
  _isRetry = false
): Promise<T> {
  const url = `${API_BASE}${path}`;
  const method = (options.method || 'GET').toUpperCase();

  const token = getStoredAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Pragma': 'no-cache',
    'Expires': '0',
    'Bypass-Tunnel-Reminder': 'true',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  if (MUTATING_METHODS.has(method)) {
    Object.assign(headers, await mutationHeaders());
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: 'include',
    });
  } catch (e: any) {
    // Native fetch rejects with TypeError on offline / DNS / CORS — wrap it
    // as ApiError(status:0) so callers see the Kurdish "Network Error" string
    // instead of the English "Failed to fetch".
    throw new ApiError(translateError(e?.message, 0), 0, [], e?.message || 'Network Error');
  }

  if (!res.ok) {
    await detectMaintenance(res);
    const err = await buildApiError(res);

    // ── CSRF auto-recovery ─────────────────────────────────────────────────
    // If the server rejected the request due to a stale/missing CSRF token
    // and we haven't already retried, evict the cached token, fetch a fresh
    // one, then replay the original request exactly once.
    if ((err as any).csrfError && !_isRetry && MUTATING_METHODS.has(method)) {
      clearStaleCsrfToken();
      csrfPrimePromise = null; // force a real network fetch on the next call
      await primeCsrfToken();
      return request<T>(path, options, true /* _isRetry */);
    }

    throw err;
  }

  return res.json();
}

/**
 * Specialised helper for FormData uploads (multer endpoints).
 * Same auth + CSRF rules as `request`, but lets the browser set the
 * multipart boundary by NOT setting Content-Type.
 */
export async function requestFormData<T>(
  path: string,
  formData: FormData,
  method: 'POST' | 'PUT' | 'PATCH' = 'POST',
  /** @internal — set to true on the automatic CSRF-retry to prevent infinite loops */
  _isRetry = false
): Promise<T> {
  const token = getStoredAuthToken();
  const headers: Record<string, string> = {
    'Bypass-Tunnel-Reminder': 'true',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...(await mutationHeaders()),
  };
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: formData,
      credentials: 'include',
    });
  } catch (e: any) {
    throw new ApiError(translateError(e?.message, 0), 0, [], e?.message || 'Network Error');
  }
  if (!res.ok) {
    await detectMaintenance(res);
    const err = await buildApiError(res);

    // ── CSRF auto-recovery ─────────────────────────────────────────────────
    if ((err as any).csrfError && !_isRetry) {
      clearStaleCsrfToken();
      csrfPrimePromise = null;
      await primeCsrfToken();
      return requestFormData<T>(path, formData, method, true /* _isRetry */);
    }

    throw err;
  }
  return res.json();
}

// ─────────────────────────────────────────────────
// System (maintenance / kill-switch)
// ─────────────────────────────────────────────────
export const systemApi = {
  getMaintenance: () => request<{ enabled: boolean }>('/system/maintenance'),
  setMaintenance: (enabled: boolean) =>
    request<{ enabled: boolean; updatedAt: string }>('/system/maintenance', {
      method: 'POST', body: JSON.stringify({ enabled }),
    }),
};

// ─────────────────────────────────────────────────
// Settings
// ─────────────────────────────────────────────────
export const settingsApi = {
  getBackupConfig: () => request<{ backupDirectoryPath: string; backupTime: string; retentionDays: number }>('/settings/backup-config'),
  updateBackupConfig: (backupDirectoryPath: string, backupTime: string, retentionDays: number) =>
    request<{ backupDirectoryPath: string; backupTime: string; retentionDays: number }>('/settings/backup-config', {
      method: 'PUT', body: JSON.stringify({ backupDirectoryPath, backupTime, retentionDays }),
    }),
};

// ─────────────────────────────────────────────────
// Departments
// ─────────────────────────────────────────────────
export const departmentsApi = {
  getAll: () => request<any[]>('/departments'),
  getById: (id: string) => request<any>(`/departments/${id}`),
  create: (data: any) => request<any>('/departments', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/departments/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/departments/${id}`, { method: 'DELETE' }),
};

// ─────────────────────────────────────────────────
// Permission Groups
// ─────────────────────────────────────────────────
export const permissionGroupsApi = {
  getAll: () => request<any[]>('/permission-groups'),
  getById: (id: string) => request<any>(`/permission-groups/${id}`),
  create: (data: { name: string, permissions: any }) => request<any>('/permission-groups', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/permission-groups/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/permission-groups/${id}`, { method: 'DELETE' }),
  assign: (id: string, employeeId: string) => request<any>(`/permission-groups/${id}/assign`, { method: 'POST', body: JSON.stringify({ employeeId }) }),
  assignToDepartment: (id: string, departmentId: string) => request<any>(`/permission-groups/${id}/assign-department`, { method: 'POST', body: JSON.stringify({ departmentId }) }),
};

// ─────────────────────────────────────────────────
// Roles
// ─────────────────────────────────────────────────
export const rolesApi = {
  getAll: () => request<any[]>('/roles'),
};

// ─────────────────────────────────────────────────
// Employees
// ─────────────────────────────────────────────────
export const employeesApi = {
  getAll: (params?: { search?: string; department?: string; status?: string; role?: string; archived?: string; limit?: number | string; take?: number | string; all?: boolean }) => {
    const cleanParams: any = {};
    if (params) Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') cleanParams[k] = v; });
    const qs = new URLSearchParams(cleanParams).toString();
    return request<any>(`/employees${qs ? `?${qs}` : ''}`);
  },
  getAllPaginated: (params?: { search?: string; department?: string; status?: string; role?: string; archived?: string; limit?: number; offset?: number; page?: number }) => {
    const cleanParams: any = { format: 'paginated' };
    if (params) Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') cleanParams[k] = v; });
    const qs = new URLSearchParams(cleanParams).toString();
    return request<any>(`/employees${qs ? `?${qs}` : ''}`);
  },
  getById: (id: string) => request<any>(`/employees/${id}`),
  create: (data: any) => request<any>('/employees', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/employees/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/employees/${id}`, { method: 'DELETE' }),
  archive: (id: string) => request<any>(`/employees/${id}/archive`, { method: 'PATCH' }),
  restore: (id: string) => request<any>(`/employees/${id}/restore`, { method: 'PATCH' }),
  updateRole: (id: string, role: string) =>
    request<any>(`/employees/${id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),
  updatePermissions: (id: string, customPermissions: Record<string, boolean>) =>
    request<any>(`/employees/${id}/permissions`, { method: 'PUT', body: JSON.stringify({ customPermissions }) }),
  uploadAvatar: (id: string, file: File): Promise<{ avatarUrl: string }> => {
    const formData = new FormData();
    formData.append('avatar', file);
    return requestFormData<{ avatarUrl: string }>(`/employees/${id}/avatar`, formData, 'PATCH');
  },
};

// ─────────────────────────────────────────────────
// Attendance
// ─────────────────────────────────────────────────
export const attendanceApi = {
  getAutomationSettings: (departmentId: string) => request<any>(`/attendance/automation-settings?departmentId=${departmentId}`),
  updateAutomationSettings: (data: any) => request<any>('/attendance/automation-settings', { method: 'PUT', body: JSON.stringify(data) }),
  getAll: (params?: {
    employeeId?: string;
    date?: string;
    startDate?: string;
    endDate?: string;
    status?: string;
    department?: string;
    /** Filter by attendance source: BIOMETRIC | MANUAL */
    source?: string;
  }) => {
    const cleanParams: Record<string, string> = {};
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') {
          cleanParams[k] = String(v);
        }
      });
    }
    const qs = new URLSearchParams(cleanParams).toString();
    return request<any[]>(`/attendance${qs ? `?${qs}` : ''}`);
  },
  getHistory: (employeeId: string) =>
    request<any[]>(`/attendance/history?employeeId=${encodeURIComponent(employeeId)}`),
  getTodayStats: () => request<{ present: number; late: number; absent: number; onLeave: number }>('/attendance/stats/today'),
  create: (data: any) => request<any>('/attendance', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/attendance/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/attendance/${id}`, { method: 'DELETE' }),
  approveEarlyLeave: (id: string) => request<any>(`/attendance/${id}/approve-early-leave`, { method: 'POST' }),
};

// ─────────────────────────────────────────────────
// Payroll
// ─────────────────────────────────────────────────
export const payrollApi = {
  getLatestPeriod: () => request<{ periodMonth: number; periodYear: number }>('/payroll/latest-period'),
  getAll: (params?: { month?: number; year?: number; department?: string; status?: string; employeeId?: string; limit?: number }) => {
    const queryObj: Record<string, string> = {};
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined) {
          queryObj[k] = String(v);
        }
      });
    }
    const qs = new URLSearchParams(queryObj).toString();
    return request<{ records: any[]; summary: any }>(`/payroll${qs ? `?${qs}` : ''}`);
  },
  forgiveDeductions: (payload: { departmentIds: string[]; adminId: string; month: number; year: number }) => 
    request<{ message: string; count: number }>('/payroll/forgive', { method: 'POST', body: JSON.stringify(payload) }),
  getById: (id: string) => request<any>(`/payroll/${id}`),
  calculate: (data: {
    employeeId: string;
    month: number;
    year: number;
    overtimeHours?: number;
    nightShiftDays?: number;
    otherAllowances?: number;
    otherDeductions?: number;
  }) => {
    const now = new Date();
    const payload = {
      employeeId: String(data.employeeId || '').trim(),
      month: Number(data.month) || now.getMonth() + 1,
      year: Number(data.year) || now.getFullYear(),
      overtimeHours: data.overtimeHours,
      nightShiftDays: data.nightShiftDays,
      otherAllowances: Number.isFinite(data.otherAllowances) ? data.otherAllowances : 0,
      otherDeductions: Number.isFinite(data.otherDeductions) ? data.otherDeductions : 0,
    };
    return request<any>('/payroll/calculate', { method: 'POST', body: JSON.stringify(payload) });
  },
  processAll: (data?: { month?: number; year?: number }) =>
    request<any>('/payroll/process-all', { method: 'POST', body: JSON.stringify(data || {}) }),
  recalculate: (data: {
    month: number;
    year: number;
    cycleStartDay?: number;
    cycleEndDay?: number;
    includeFridays?: boolean;
    forgivenDepartments?: string[];
  }) =>
    request<any>('/payroll/recalculate', { method: 'POST', body: JSON.stringify(data) }),
  submitForApproval: (data?: {
    month?: number;
    year?: number;
    cycleStartDay?: number;
    cycleEndDay?: number;
    includeFridays?: boolean;
  }) =>
    request<any>('/payroll/submit-for-approval', { method: 'POST', body: JSON.stringify(data || {}) }),
  getHistory: (params?: { month?: number; year?: number }) => {
    const qs = new URLSearchParams(
      Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]))
    ).toString();
    return request<{ records: any[] }>(`/payroll/history${qs ? `?${qs}` : ''}`);
  },
  getHistoryById: (id: string) => request<any>(`/payroll/history/${id}`),
  updateStatus: (id: string, status: string) =>
    request<any>(`/payroll/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  update: (id: string, data: any) => request<any>(`/payroll/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
};

// ─────────────────────────────────────────────────
// Leaves
// ─────────────────────────────────────────────────
export const leavesApi = {
  getAll: (params?: {
    employeeId?: string;
    status?: string;
    type?: string;
    startDate?: string;
    endDate?: string;
    departmentId?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams(
      Object.fromEntries(
        Object.entries(params || {})
          .filter(([, v]) => v !== undefined && v !== '')
          .map(([k, v]) => [k, String(v)])
      )
    ).toString();
    return request<any[]>(`/leaves${qs ? `?${qs}` : ''}`);
  },
  getStats: () => request<{ pending: number; approved: number; rejected: number; onLeaveToday: number }>('/leaves/stats'),
  getAnalytics: (year?: number) => {
    const qs = year ? `?year=${year}` : '';
    return request<{
      year: number;
      monthlyTrends: Array<{ month: string; SICK: number; ANNUAL: number; MATERNITY: number; EMERGENCY: number; UNPAID: number }>;
      departmentLeaves: Array<{ dept: string; total: number }>;
      typeBreakdown: Array<{ name: string; value: number }>;
      detailedRecords: any[];
    }>(`/leaves/analytics${qs}`);
  },
  getBalance: (employeeId: string) =>
    request<{
      employeeId: string;
      annualLeaveBalance: number;
      sickLeaveBalance: number;
    }>(`/leaves/balance/${employeeId}`),
  create: (data: {
    employeeId: string;
    type: string;
    startDate: string;
    endDate: string;
    reason: string;
  }) => request<any>('/leaves', { method: 'POST', body: JSON.stringify(data) }),
  updateStatus: (id: string, status: string, params?: { approvedById?: string; comments?: string }) =>
    request<any>(`/leaves/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, ...params }) }),
  delete: (id: string) => request<any>(`/leaves/${id}`, { method: 'DELETE' }),
};

// ─────────────────────────────────────────────────
// Auth
// ─────────────────────────────────────────────────
/**
 * Login response is one of:
 *  - `{ user }`                      → fully signed in (cookies set)
 *  - `{ requires2Fa: true, tempToken }` → must complete /2fa/verify next
 */
export type LoginResponse =
  | { user: any; requires2Fa?: false; requirePasswordChange?: false; tempToken?: undefined }
  | { user?: undefined; requires2Fa: true; requirePasswordChange?: false; tempToken: string }
  | { user?: undefined; requires2Fa?: false; requirePasswordChange: true; tempToken: string };

export const authApi = {
  login: (credentials: { identifier?: string; email?: string; phone?: string; password: string; tenantSlug?: string; rememberMe?: boolean }) =>
    request<LoginResponse>('/auth/login', { method: 'POST', body: JSON.stringify(credentials) }),
  logout: () => request<{ message: string }>('/auth/logout', { method: 'POST' }),
  me: () => request<{ user: any }>('/auth/me'),
  refresh: () => request<{ user: any }>('/auth/refresh', { method: 'POST' }),
  // ── Two-factor (TOTP) ───────────────────────────────────────────────────
  verify2Fa: (data: { tempToken: string; code: string }) =>
    request<{ user: any }>('/auth/2fa/verify', { method: 'POST', body: JSON.stringify(data) }),
  // Initial password change after admin-created accounts. Consumes the
  // password-change tempToken returned by /login when mustChangePassword
  // is true. On success the server sets auth + CSRF cookies and we are
  // fully signed in.
  changeInitialPassword: (data: { tempToken: string; newPassword: string }) =>
    request<
      | { user: any; requires2Fa?: false; tempToken?: undefined }
      | { user?: undefined; requires2Fa: true; tempToken: string }
    >('/auth/change-initial-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  generate2Fa: () =>
    request<{ otpauthUrl: string; qrDataUrl: string; secret: string }>(
      '/auth/2fa/generate',
      { method: 'POST' },
    ),
  enable2Fa: (code: string) =>
    request<{ message: string; twoFactorEnabled: true }>(
      '/auth/2fa/enable',
      { method: 'POST', body: JSON.stringify({ code }) },
    ),
};

// ─────────────────────────────────────────────────
// Payroll Adjustments (Bonus / Deduction / SalaryIncrease)
// ─────────────────────────────────────────────────
export const adjustmentsApi = {
  getBonuses: (employeeId?: string, month?: number, year?: number, startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (employeeId) params.append('employeeId', employeeId);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (!startDate && !endDate) {
      if (month) params.append('month', month.toString());
      if (year) params.append('year', year.toString());
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<any[]>(`/adjustments/bonuses${qs}`);
  },
  createBonus: (data: { employeeId: string; amount: number; reason: string; date: string }) =>
    request<any>('/adjustments/bonuses', { method: 'POST', body: JSON.stringify(data) }),
  deleteBonus: (id: string) =>
    request<any>(`/adjustments/bonuses/${id}`, { method: 'DELETE' }),

  getDeductions: (employeeId?: string, month?: number, year?: number, startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (employeeId) params.append('employeeId', employeeId);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (!startDate && !endDate) {
      if (month) params.append('month', month.toString());
      if (year) params.append('year', year.toString());
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<any[]>(`/adjustments/deductions${qs}`);
  },
  createDeduction: (data: { employeeId: string; name: string; amount: number; date?: string }) =>
    request<any>('/adjustments/deductions', { method: 'POST', body: JSON.stringify(data) }),
  toggleDeduction: (id: string) =>
    request<any>(`/adjustments/deductions/${id}/toggle`, { method: 'PATCH' }),
  deleteDeduction: (id: string) =>
    request<any>(`/adjustments/deductions/${id}`, { method: 'DELETE' }),

  getSalaryIncreases: (employeeId?: string) => {
    const qs = employeeId ? `?employeeId=${employeeId}` : '';
    return request<any[]>(`/adjustments/salary-increases${qs}`);
  },
  createSalaryIncrease: (data: {
    employeeId: string;
    oldSalary: number;
    newSalary: number;
    effectiveDate: string;
    reason: string;
  }) => request<any>('/adjustments/salary-increases', { method: 'POST', body: JSON.stringify(data) }),
  deleteSalaryIncrease: (id: string) =>
    request<any>(`/adjustments/salary-increases/${id}`, { method: 'DELETE' }),
};

// ─────────────────────────────────────────────────
// Documents
// ─────────────────────────────────────────────────
export const documentsApi = {
  getByEmployee: (employeeId: string) =>
    request<any[]>(`/documents?employeeId=${employeeId}`),
  getExpiring: (days = 30) =>
    request<Array<{
      id: string; firstName: string; lastName: string; jobTitle: string;
      email: string; avatar: string | null; licenseExpiryDate: string;
      daysLeft: number; department: { name: string };
    }>>(`/documents/expiring?days=${days}`),
  create: (data: { employeeId: string; documentType: string; fileName: string; fileUrl: string; expiryDate?: string }) =>
    request<any>('/documents', { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/documents/${id}`, { method: 'DELETE' }),
};

// ─────────────────────────────────────────────────
// Candidates (ATS)
// ─────────────────────────────────────────────────
export const candidatesApi = {
  getAll: (params?: { status?: string; departmentId?: string }) => {
    const qs = new URLSearchParams(
      Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== undefined))
    ).toString();
    return request<any[]>(`/candidates${qs ? `?${qs}` : ''}`);
  },
  getById: (id: string) => request<any>(`/candidates/${id}`),
  create: (data: {
    firstName: string; lastName: string; email: string; phone?: string;
    cvUrl?: string; cvFileName?: string; appliedDepartmentId: string; notes?: string;
  }) => request<any>('/candidates', { method: 'POST', body: JSON.stringify(data) }),
  updateStatus: (id: string, status: string, extra?: { probationEndDate?: string; notes?: string }) =>
    request<any>(`/candidates/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, ...extra }) }),
  hire: (id: string, data?: { jobTitle?: string; baseSalary?: number; role?: string }) =>
    request<any>(`/candidates/${id}/hire`, { method: 'POST', body: JSON.stringify(data || {}) }),
  delete: (id: string) => request<any>(`/candidates/${id}`, { method: 'DELETE' }),
};

// ─────────────────────────────────────────────────
// Shifts
// ─────────────────────────────────────────────────
export const shiftsApi = {
  getUpcoming: (employeeId: string) =>
    request<any | null>(`/shifts/upcoming?employeeId=${encodeURIComponent(employeeId)}`),
  getColleagues: (departmentId: string, excludeEmployeeId: string) =>
    request<any[]>(`/shifts/colleagues?departmentId=${encodeURIComponent(departmentId)}&excludeEmployeeId=${encodeURIComponent(excludeEmployeeId)}`),
  getAll: (params?: { weekStart?: string; startDate?: string; endDate?: string; employeeId?: string; departmentId?: string; approvalStatus?: string; page?: number; limit?: number; skip?: number; offset?: number; format?: string }) => {
    const qs = new URLSearchParams(
      Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== undefined))
    ).toString();
    return request<any[]>(`/shifts${qs ? `?${qs}` : ''}`);
  },
  create: (data: { employeeId: string; date: string; type: string; status?: string; approvalStatus?: string }) =>
    request<any>('/shifts', { method: 'POST', body: JSON.stringify(data) }),
  bulkCreate: (data: { startDate: string; endDate: string; departmentIds?: string[]; employeeIds?: string[]; excludedDays?: number[]; type: string }) =>
    request<any>('/shifts/bulk', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: { type?: string; status?: string; approvalStatus?: string }) =>
    request<any>(`/shifts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  approve: (id: string) =>
    request<any>(`/shifts/${id}/approve`, { method: 'PUT' }),
  bulkApprove: (shiftIds: string[]) =>
    request<any>('/shifts/requests/bulk-approve', { method: 'POST', body: JSON.stringify({ shiftIds }) }),
  reject: (id: string) =>
    request<any>(`/shifts/${id}/reject`, { method: 'PUT' }),
  delete: (id: string) => request<any>(`/shifts/${id}`, { method: 'DELETE' }),
};

// ─────────────────────────────────────────────────
// Shift Swaps
// ─────────────────────────────────────────────────
export const shiftSwapsApi = {
  create: (data: { requesterId: string; targetEmployeeId: string; requestedShiftId: string; targetShiftId?: string; reason?: string }) =>
    request<any>('/shift-swaps', { method: 'POST', body: JSON.stringify(data) }),
  getAll: () => request<any[]>('/shift-swaps'),
  updateStatus: (id: string, status: string, rejectionReason?: string) =>
    request<any>(`/shift-swaps/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, rejectionReason }) }),
  // Self-service endpoint for the target colleague of a swap. The admin
  // status route above is locked behind requireAdmin and would 403 a
  // regular employee — this dedicated route handles the very first
  // PENDING_COLLEAGUE → PENDING_DEPT_HEAD / REJECTED transition that the
  // target staff member performs from their own dashboard.
  respondAsColleague: (id: string, action: 'ACCEPT' | 'REJECT', rejectionReason?: string) =>
    request<any>(`/shift-swaps/${id}/respond-colleague`, {
      method: 'PATCH',
      body: JSON.stringify({ action, rejectionReason }),
    }),
};

// ─────────────────────────────────────────────────
// Shift Types (Templates)
// ─────────────────────────────────────────────────
export const shiftTypesApi = {
  getAll: () => request<any[]>('/shift-types'),
  create: (data: { name: string; label: string; startTime: string; endTime: string; color?: string; bgColor?: string }) =>
    request<any>('/shift-types', { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/shift-types/${id}`, { method: 'DELETE' }),
};

// ─────────────────────────────────────────────────
// Performance Reviews
// ─────────────────────────────────────────────────
export const performanceApi = {
  getAll: () => request<any[]>('/performance'),
  getByEmployee: (employeeId: string) => request<any[]>(`/performance/employee/${employeeId}`),
  create: (data: { employeeId: string; score: number; notes: string; date?: string }) =>
    request<any>('/performance', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: { score?: number; notes?: string; date?: string }) =>
    request<any>(`/performance/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/performance/${id}`, { method: 'DELETE' }),
};

// ─────────────────────────────────────────────────
// Reports
// ─────────────────────────────────────────────────
export interface DailyPunchBreakInterval {
  outTime: string;
  inTime: string;
  minutes: number;
}

export interface DailyPunchReportRow {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentId: string;
  departmentName: string;
  date: string;
  punchCount: number;
  checkIn: string | null;
  checkOut: string | null;
  allPunches: string[];
  breaks: DailyPunchBreakInterval[];
  totalBreakMinutes: number;
  allowedBreakMinutes: number;
  excessBreakMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  graceMinutes: number;
  graceMode: string;
  shiftDurationMinutes: number;
  breakDeductionIqd: number;
  estimatedDeductionIqd: number;
  status: string;
  source: 'BIOMETRIC' | 'ATTENDANCE';
}

export interface DailyPunchReportResponse {
  rows: DailyPunchReportRow[];
  summary: {
    totalRows: number;
    totalPunches: number;
    totalBreakMinutes: number;
    totalExcessBreakMinutes: number;
    totalLateMinutes: number;
    totalEarlyLeaveMinutes: number;
    totalDeductionIqd: number;
    totalBreakDeductionIqd: number;
  };
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  cycleConfig: {
    mode: 'CALENDAR' | 'CUSTOM';
    startDay: number;
    endDay: number;
    startKey: string;
    endKey: string;
  };
  permissions: {
    scope: 'ALL' | 'DEPT' | 'SELF';
  };
}

export const reportsApi = {
  getHR: () => request<any>('/reports/hr'),
  getPayroll: (params?: { month?: number; year?: number }) => {
    const qs = new URLSearchParams(
      Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]))
    ).toString();
    return request<any>(`/reports/payroll${qs ? `?${qs}` : ''}`);
  },
  getAdvancedReport: (params: { type: number; month: number; year: number; departmentId?: string }) => {
    let url = `/reports/advanced?type=${params.type}&month=${params.month}&year=${params.year}`;
    if (params.departmentId) url += `&departmentId=${params.departmentId}`;
    return request<any>(url);
  },
  getDailyPunches: (params?: {
    employeeId?: string;
    departmentId?: string;
    month?: number;
    year?: number;
    startDate?: string;
    endDate?: string;
    onlyMultiPunch?: boolean;
    onlyExcessBreak?: boolean;
    page?: number;
    limit?: number;
    all?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.employeeId) qs.set('employeeId', params.employeeId);
    if (params?.departmentId) qs.set('departmentId', params.departmentId);
    if (params?.month) qs.set('month', String(params.month));
    if (params?.year) qs.set('year', String(params.year));
    if (params?.startDate) qs.set('startDate', params.startDate);
    if (params?.endDate) qs.set('endDate', params.endDate);
    if (params?.onlyMultiPunch) qs.set('onlyMultiPunch', 'true');
    if (params?.onlyExcessBreak) qs.set('onlyExcessBreak', 'true');
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.all) qs.set('all', 'true');
    const query = qs.toString();
    return request<DailyPunchReportResponse>(`/reports/daily-punches${query ? `?${query}` : ''}`);
  },
};

// ─────────────────────────────────────────────────
// Announcements
// ─────────────────────────────────────────────────
export const announcementsApi = {
  getAll: (params?: { department?: string; date?: string; search?: string; readStatus?: string; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.department) q.append('department', params.department);
    if (params?.date) q.append('date', params.date);
    if (params?.search) q.append('search', params.search);
    if (params?.readStatus) q.append('readStatus', params.readStatus);
    if (params?.limit) q.append('limit', String(params.limit));
    const qs = q.toString();
    return request<any[]>(`/announcements${qs ? `?${qs}` : ''}`);
  },
  getReadStatus: () => request<{ readIds: string[]; unreadCount: number }>('/announcements/read-status'),
  markAsRead: (id: string) => request<any>(`/announcements/${id}/read`, { method: 'POST' }),
  markAllAsRead: () => request<any>('/announcements/mark-all-read', { method: 'POST' }),
  history: () => request<any[]>('/announcements/history'),
  create: (data: { title: string; content: string; targetDepartmentId?: string | null; image?: File | null }) => {
    const form = new FormData();
    form.append('title', data.title);
    form.append('content', data.content);
    if (data.targetDepartmentId) form.append('targetDepartmentId', data.targetDepartmentId);
    if (data.image) form.append('image', data.image);
    return requestFormData<any>('/announcements', form, 'POST');
  },
  delete: (id: string) => request<any>(`/announcements/${id}`, { method: 'DELETE' }),
};

// ─────────────────────────────────────────────────
// Dashboard
// ─────────────────────────────────────────────────
export const dashboardApi = {
  getStats: () => request<any>('/dashboard/stats'),
  getTrends: () =>
    request<{
      weekly: Array<{ week: string; present: number; absent: number; late: number }>;
      departments: Array<{ dept: string; total: number; present: number; leave: number }>;
      deptRates: Array<{ name: string; rate: number }>;
    }>('/dashboard/trends'),
};

// ─────────────────────────────────────────────────
// Licenses (Compliance)
// ─────────────────────────────────────────────────
export const licensesApi = {
  getAll: () => request<any[]>('/licenses'),
  create: (data: {
    employeeId: string;
    licenseType: string;
    licenseNumber: string;
    issuingAuthority?: string;
    issueDate: string;
    expiryDate: string;
    notes?: string;
    documentUrl?: string;
  }) => request<any>('/licenses', { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/licenses/${id}`, { method: 'DELETE' }),
};

// ─────────────────────────────────────────────────
// Backup / Restore (binary endpoints — not JSON)
// ─────────────────────────────────────────────────
export interface SavedBackupFile {
  filename: string;
  type: 'auto' | 'manual';
  sizeBytes: number;
  createdAt: string;
  modifiedAt: string;
}

export const backupApi = {
  triggerExportDownload: async () => {
    const url = `${API_BASE}/backup/export`;
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) {
      let msg = 'Failed to download backup';
      try { const body = await res.json(); msg = body.details || body.error || msg; } catch { }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = blobUrl;
    const date = new Date().toISOString().slice(0, 10);
    a.download = `HR_Backup_${date}.zip`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(blobUrl);
    a.remove();
  },
  restore: async (file: File): Promise<any> => {
    const fd = new FormData();
    fd.append('backup', file);
    return requestFormData<any>('/backup/import', fd, 'POST');
  },
  listSaved: async (): Promise<{ backups: SavedBackupFile[] }> => {
    return request<{ backups: SavedBackupFile[] }>('/backup/list');
  },
  triggerSavedDownload: async (filename: string) => {
    const url = `${API_BASE}/backup/download/${encodeURIComponent(filename)}`;
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) {
      let msg = 'Failed to download backup';
      try { const body = await res.json(); msg = body.details || body.error || msg; } catch { }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(blobUrl);
    a.remove();
  },
};

// ─────────────────────────────────────────────────
// Health check
// ─────────────────────────────────────────────────
// ─── Audit Logs (admin only) ─────────────────────────────────────────────────
export interface AuditLogRow {
  id: string;
  createdAt: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | string;
  entityName: string;
  entityId: string | null;
  ipAddress: string | null;
  method: string | null;
  path: string | null;
  statusCode: number | null;
  userId: string | null;
  userEmail: string | null;
  userName: string | null;
}

export const auditLogsApi = {
  list: () => request<AuditLogRow[]>('/audit-logs'),
};

export const healthCheck = () => request<{ status: string; timestamp: string }>('/health');

// ─────────────────────────────────────────────────
// Project Sites (GPS geofencing)
// ─────────────────────────────────────────────────
export const projectSitesApi = {
  /** List all project sites. Pass all=true to include inactive (admin). */
  getAll: (all = false) =>
    request<any[]>(`/project-sites${all ? '?all=true' : ''}`),
  getById: (id: string) => request<any>(`/project-sites/${id}`),
  create: (data: { name: string; latitude: number; longitude: number; radius: number }) =>
    request<any>('/project-sites', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: { name?: string; latitude?: number; longitude?: number; radius?: number; isActive?: boolean }) =>
    request<any>(`/project-sites/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  /** Soft-delete: sets isActive = false on the backend. */
  delete: (id: string) => request<any>(`/project-sites/${id}`, { method: 'DELETE' }),
};

export const inventoryApi = {
  getAll: () => request<any[]>('/inventory'),
  getById: (id: string) => request<any>(`/inventory/${id}`),
  createItem: (data: any) => request<any>('/inventory', { method: 'POST', body: JSON.stringify(data) }),
  bulkCreateItems: (data: { items: any[] }) => request<any>('/inventory/bulk', { method: 'POST', body: JSON.stringify(data) }),
  updateItem: (id: string, data: any) => request<any>(`/inventory/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteItem: (id: string) => request<any>(`/inventory/${id}`, { method: 'DELETE' }),
  deleteAllItems: () => request<any>('/inventory/all', { method: 'DELETE' }),
  recordMovement: (data: any) => request<any>('/inventory/movement', { method: 'POST', body: JSON.stringify(data) }),
  createCategory: (name: string) => request<any>('/inventory/categories', { method: 'POST', body: JSON.stringify({ name }) }),
  getCategories: () => request<any[]>('/inventory/categories'),
  deleteCategory: (name: string) => request<any>(`/inventory/categories/${encodeURIComponent(name)}`, { method: 'DELETE' }),
  // Legacy support for YardInventory
  scanMaterial: async (barcode: string) => {
    const res = await fetch(`${API_BASE}/inventory/scan/${barcode}`);
    if (!res.ok) throw new Error('Material not found');
    return res.json();
  },
  addMaterial: (data: any) => request<any>('/inventory', { method: 'POST', body: JSON.stringify(data) }),
};

// ─────────────────────────────────────────────────
// Biometric (ZKTeco ADMS)
// ─────────────────────────────────────────────────
export interface BiometricDeviceRow {
  id: string;
  serialNumber: string;
  name: string;
  location: string | null;
  area?: string | null;
  ipAddress: string | null;
  lastIp?: string | null;
  timezone?: number;
  firmwareVersion?: string | null;
  fpQty?: number;
  faceQty?: number;
  palmQty?: number;
  transactionQty?: number;
  pendingCmdQty?: number;
  totalCmdQty?: number;
  isActive: boolean;
  isEnrollmentStation?: boolean;
  autoSyncBiometrics?: boolean;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceCommandRow {
  id: string;
  seq: number;
  deviceSn: string;
  deviceName?: string | null;
  commandType: string;
  commandText: string;
  status: 'PENDING' | 'SENT' | 'ACK_OK' | 'ACK_ERROR';
  returnCode: number | null;
  rawAck: string | null;
  sentAt: string | null;
  ackedAt: string | null;
  createdAt: string;
}

export interface EmployeeBiometricRow {
  id: string;
  enrollId: string;
  employeeId: string | null;
  name: string | null;
  privilege: number;
  cardNo: string | null;
  hasFingerprint: boolean;
  fingerprintCount: number;
  fpVersion?: string | null;
  hasFace: boolean;
  faceVersion?: string | null;
  faceMajorVer?: string | null;
  faceMinorVer?: string | null;
  hasPalm?: boolean;
  palmCount?: number;
  hasVlFace?: boolean;
  vlFaceVersion?: string | null;
  hasBioPhoto?: boolean;
  hasUserPic: boolean;
  bioPhotoBase64?: string | null;
  userPicSize: number | null;
  userPicRegisteredAt?: string | null;
  sourceDeviceSn: string | null;
  deviceName?: string | null;
  updatedAt: string;
  employee?: {
    id: string;
    employeeId: string;
    firstName: string;
    lastName: string;
    avatar?: string | null;
    biometricEnrollId: string | null;
    department?: { id: string; name: string } | null;
  } | null;
}

export interface BioPhotoComparisonRow {
  id: string;
  enrollId: string;
  employeeCode: string | null;
  employeeName: string;
  departmentName: string | null;
  userPhotoUrl: string | null;
  bioPhotoDataUrl: string | null;
  serialNumber: string | null;
  deviceName: string | null;
  area: string | null;
  registeredAt: string;
}

export interface BiometricPunchRow {
  id: string;
  deviceSn: string;
  deviceName?: string | null;
  bioPhotoBase64?: string | null;
  enrollId: string;
  punchTime: string;
  inOutState: number | null;
  verifyMode: number | null;
  processed: boolean;
  employeeId: string | null;
  error: string | null;
  createdAt: string;
  employee: {
    id: string;
    employeeId: string;
    firstName: string;
    lastName: string;
    avatar?: string | null;
    biometricEnrollId: string | null;
    department?: { id: string; name: string } | null;
  } | null;
}

export const biometricApi = {
  getDevices: () => request<BiometricDeviceRow[]>('/biometric/devices'),
  createDevice: (data: {
    serialNumber: string;
    name: string;
    area?: string | null;
    ipAddress?: string | null;
    timezone?: number;
    isActive?: boolean;
    isEnrollmentStation?: boolean;
    autoSyncBiometrics?: boolean;
  }) =>
    request<BiometricDeviceRow>('/biometric/devices', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateDevice: (
    id: string,
    data: {
      name?: string;
      location?: string | null;
      area?: string | null;
      ipAddress?: string | null;
      timezone?: number;
      isActive?: boolean;
      isEnrollmentStation?: boolean;
      autoSyncBiometrics?: boolean;
    },
  ) =>
    request<BiometricDeviceRow>(`/biometric/devices/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteDevice: (id: string) =>
    request<{ ok: boolean; serialNumber: string }>(`/biometric/devices/${id}`, {
      method: 'DELETE',
    }),
  getPunches: (params?: {
    deviceSn?: string;
    processed?: string;
    search?: string;
    from?: string;
    to?: string;
    limit?: number;
  }) => {
    const clean: Record<string, string> = {};
    if (params?.deviceSn) clean.deviceSn = params.deviceSn;
    if (params?.processed !== undefined && params?.processed !== '') clean.processed = params.processed;
    if (params?.search) clean.search = params.search;
    if (params?.from) clean.from = params.from;
    if (params?.to) clean.to = params.to;
    if (params?.limit) clean.limit = String(params.limit);
    const qs = new URLSearchParams(clean).toString();
    return request<BiometricPunchRow[]>(`/biometric/punches${qs ? `?${qs}` : ''}`);
  },
  getCommands: (params?: { deviceSn?: string; status?: string }) => {
    const clean: Record<string, string> = {};
    if (params?.deviceSn) clean.deviceSn = params.deviceSn;
    if (params?.status) clean.status = params.status;
    const qs = new URLSearchParams(clean).toString();
    return request<DeviceCommandRow[]>(`/biometric/commands${qs ? `?${qs}` : ''}`);
  },
  getCommand: (id: string) =>
    request<DeviceCommandRow>(`/biometric/commands/${encodeURIComponent(id)}`),
  getNextEnrollId: (type: 'employee' | 'student') =>
    request<{ nextEnrollId: string; type: 'employee' | 'student'; range: string }>(
      `/biometric/next-enroll-id?type=${type}`,
    ),
  enrollRemote: (data: {
    employeeId?: string;
    studentId?: string;
    biometricEnrollId?: string;
    deviceSn: string;
    fingerIndex: number;
  }) =>
    request<{
      commandId: string;
      seq: number;
      commandType: string;
      deviceSn: string;
      deviceName: string;
      enrollId: string;
      fingerIndex: number;
      status: DeviceCommandRow['status'];
    }>('/biometric/enroll-remote', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  enrollUsb: (data: {
    employeeId?: string;
    studentId?: string;
    biometricEnrollId?: string;
    templateBase64?: string;
    fingerIndex?: number;
    version?: string;
    cardNo?: string;
    autoSync?: boolean;
  }) =>
    request<{
      ok: boolean;
      enrollId: string;
      fingerIndex: number;
      version: string;
      fingerprintCount: number;
      cardNo: string | null;
      queuedCount: number;
      deviceCount: number;
    }>('/biometric/enroll-usb', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  clearPendingCommands: (deviceSns?: string[]) =>
    request<{ deletedCount: number }>('/biometric/commands/clear-pending', {
      method: 'POST',
      body: JSON.stringify({ deviceSns }),
    }),
  getEmployeeBiometrics: () =>
    request<EmployeeBiometricRow[]>('/biometric/employee-biometrics'),
  getBioPhotos: () =>
    request<BioPhotoComparisonRow[]>('/biometric/bio-photos'),
  syncUsers: (data: { deviceSns: string[]; employeeIds?: string[]; enrollIds?: string[]; includeBiometrics?: boolean }) =>
    request<{ queuedCount: number; deviceCount: number; userCount: number }>('/biometric/sync-users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteUser: (data: { enrollId: string; deviceSns?: string[] }) =>
    request<{ queuedCount: number; deviceCount: number; enrollId: string }>('/biometric/delete-user', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  sendCommand: (data: {
    deviceSns: string[];
    action: 'SYNC_TIME' | 'REBOOT' | 'CLEAR_LOG' | 'CLEAR_DATA' | 'INFO' | 'DATA_QUERY' | 'UPLOAD_TRANSACTION';
    confirmClearData?: boolean;
  }) =>
    request<{ queuedCount: number; deviceCount: number; action: string; commandText: string }>('/biometric/devices/command', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

// ─────────────────────────────────────────────────
// School Transport (Isolated Module)
// ─────────────────────────────────────────────────
export const schoolTransportApi = {
  getDriverMe: (routeId?: string) =>
    request<any>(`/school-transport/driver/me${routeId ? `?routeId=${encodeURIComponent(routeId)}` : ''}`),
  getBuses: () => request<any[]>('/school-transport/buses'),
  getDrivers: () => request<any[]>('/school-transport/drivers'),
  getRoutes: () => request<any[]>('/school-transport/routes'),
  createRoute: (data: {
    name: string;
    code: string;
    vehicleId?: string | null;
    driverEmployeeId?: string | null;
    driverName?: string | null;
    driverPhone?: string | null;
    isActive?: boolean;
    autoStartEnabled?: boolean;
    shiftStart?: string | null;
    shiftEnd?: string | null;
    shiftDays?: number[];
    startMinDistanceMeters?: number;
    startMinSpeedKmh?: number;
  }) => request<any>('/school-transport/routes', { method: 'POST', body: JSON.stringify(data) }),
  updateRoute: (id: string, data: any) =>
    request<any>(`/school-transport/routes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteRoute: (id: string) =>
    request<any>(`/school-transport/routes/${id}`, { method: 'DELETE' }),
  addStop: (routeId: string, data: { name: string; latitude: number; longitude: number; radiusMeters?: number; orderIndex?: number; scheduledTime?: string }) =>
    request<any>(`/school-transport/routes/${routeId}/stops`, { method: 'POST', body: JSON.stringify(data) }),
  updateStop: (id: string, data: { name?: string; latitude?: number; longitude?: number; radiusMeters?: number; orderIndex?: number; scheduledTime?: string }) =>
    request<any>(`/school-transport/stops/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteStop: (id: string) =>
    request<any>(`/school-transport/stops/${id}`, { method: 'DELETE' }),
  getStudents: (routeId?: string) =>
    request<any[]>(`/school-transport/students${routeId ? `?routeId=${encodeURIComponent(routeId)}` : ''}`),
  createStudent: (data: { routeId: string; stopId?: string | null; studentName: string; guardianName?: string; guardianPhone?: string }) =>
    request<any>('/school-transport/students', { method: 'POST', body: JSON.stringify(data) }),
  updateStudent: (id: string, data: any) =>
    request<any>(`/school-transport/students/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteStudent: (id: string) =>
    request<any>(`/school-transport/students/${id}`, { method: 'DELETE' }),
  startTrip: (data: { vehicleId: string; routeId?: string | null; driverEmployeeId?: string | null; startLat?: number; startLng?: number; notes?: string }) =>
    request<any>('/school-transport/trips/start', { method: 'POST', body: JSON.stringify(data) }),
  logLocation: (tripId: string, data: { latitude: number; longitude: number; speed?: number; speedKmh?: number; accuracy?: number; timestamp?: string }) =>
    request<any>(`/school-transport/trips/${tripId}/location`, { method: 'POST', body: JSON.stringify(data) }),
  driverPing: (data: { routeId?: string; vehicleId?: string; latitude: number; longitude: number; accuracy?: number; speedKmh?: number; timestamp?: string }) =>
    request<{ status: string; tripId?: string; log?: any; motionHits?: number; movedMeters?: number; accuracy?: number }>(
      '/school-transport/driver/ping',
      { method: 'POST', body: JSON.stringify(data) },
    ),
  logBoarding: (
    tripId: string,
    data: {
      studentId: string;
      status?: 'BOARDED' | 'ALIGHTED' | 'DROPPED_OFF' | 'ABSENT' | 'DROPPED';
      eventType?: 'BOARDED' | 'ALIGHTED' | 'DROPPED_OFF' | 'ABSENT' | 'DROPPED';
      busStopId?: string | null;
      note?: string;
      lat?: number;
      lng?: number;
      forceOverride?: boolean;
    },
  ) =>
    request<any>(`/school-transport/trips/${tripId}/boarding`, { method: 'POST', body: JSON.stringify(data) }),
  endTrip: (tripId: string, data?: { endLat?: number; endLng?: number; notes?: string }) =>
    request<any>(`/school-transport/trips/${tripId}/end`, { method: 'POST', body: JSON.stringify(data || {}) }),
  getTripDetails: (tripId: string) =>
    request<any>(`/school-transport/trips/${tripId}/details`),
  getHistory: (params?: { routeId?: string; vehicleId?: string; driverEmployeeId?: string; status?: string; from?: string; to?: string }) => {
    const clean: Record<string, string> = {};
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') clean[k] = v;
      });
    }
    const qs = new URLSearchParams(clean).toString();
    return request<{ trips: any[]; summary: any }>(`/school-transport/history${qs ? `?${qs}` : ''}`);
  },
  getRewards: (driverEmployeeId?: string) =>
    request<{ rewards: any[]; driverSummaries: any[] }>(
      `/school-transport/rewards${driverEmployeeId ? `?driverEmployeeId=${encodeURIComponent(driverEmployeeId)}` : ''}`,
    ),
  awardReward: (data: { driverEmployeeId?: string | null; driverName?: string; tripId?: string | null; amount: number; reason: string; syncToPayrollBonus?: boolean }) =>
    request<any>('/school-transport/rewards', { method: 'POST', body: JSON.stringify(data) }),
  getAlerts: (params?: { type?: string; routeId?: string; vehicleId?: string; unreadOnly?: boolean; from?: string; to?: string }) => {
    const clean: Record<string, string> = {};
    if (params) {
      if (params.type) clean.type = params.type;
      if (params.routeId) clean.routeId = params.routeId;
      if (params.vehicleId) clean.vehicleId = params.vehicleId;
      if (params.unreadOnly) clean.unreadOnly = 'true';
      if (params.from) clean.from = params.from;
      if (params.to) clean.to = params.to;
    }
    const qs = new URLSearchParams(clean).toString();
    return request<{ alerts: any[]; unreadCount: number }>(`/school-transport/alerts${qs ? `?${qs}` : ''}`);
  },
  markAlertRead: (id: string) =>
    request<any>(`/school-transport/alerts/${id}/read`, { method: 'PATCH' }),
  markAllAlertsRead: () =>
    request<any>('/school-transport/alerts/read-all', { method: 'PATCH' }),
};

// ─────────────────────────────────────────────────
// Students, Classes & Tuition Installments API
// ─────────────────────────────────────────────────
export const studentsApi = {
  getClasses: (academicYear?: string) =>
    request<any[]>(`/students/classes${academicYear ? `?academicYear=${encodeURIComponent(academicYear)}` : ''}`),
  getClassDetails: (id: string) =>
    request<any>(`/students/classes/${id}`),
  createClass: (data: {
    name: string;
    section?: string;
    academicYear: string;
    capacity?: number;
    homeroomTeacher?: string;
    isActive?: boolean;
  }) => request<any>('/students/classes', { method: 'POST', body: JSON.stringify(data) }),
  updateClass: (id: string, data: any) =>
    request<any>(`/students/classes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteClass: (id: string) =>
    request<any>(`/students/classes/${id}`, { method: 'DELETE' }),

  getStudents: (params?: {
    classId?: string;
    routeId?: string;
    status?: string;
    paymentStatus?: string;
    search?: string;
  }) => {
    const clean: Record<string, string> = {};
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '' && v !== 'ALL') clean[k] = v;
      });
    }
    const qs = new URLSearchParams(clean).toString();
    return request<any[]>(`/students${qs ? `?${qs}` : ''}`);
  },
  createStudent: (data: any) =>
    request<any>('/students', { method: 'POST', body: JSON.stringify(data) }),
  updateStudent: (id: string, data: any) =>
    request<any>(`/students/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteStudent: (id: string) =>
    request<any>(`/students/${id}`, { method: 'DELETE' }),

  saveFeePlan: (
    studentId: string,
    data: {
      academicYear: string;
      tuitionAmount: number;
      transportFee?: number;
      discountAmount?: number;
      installmentCount: number;
      firstDueDate: string;
      dueDates?: string[];
      notes?: string;
    },
  ) => request<any>(`/students/${studentId}/fee-plan`, { method: 'POST', body: JSON.stringify(data) }),
  getInstallments: (studentId: string) =>
    request<any>(`/students/${studentId}/installments`),
  payInstallment: (
    installmentId: string,
    data: {
      amount: number;
      paymentMethod: 'CASH' | 'CARD' | 'TRANSFER';
      receiptNumber?: string;
      paidAt?: string;
      notes?: string;
    },
  ) => request<any>(`/students/installments/${installmentId}/pay`, { method: 'POST', body: JSON.stringify(data) }),
  getFinanceSummary: (filter: 'ALL' | 'UNPAID' | 'OVERDUE' = 'ALL', classId?: string) => {
    const qs = new URLSearchParams({ filter });
    if (classId) qs.set('classId', classId);
    return request<{ kpis: any; installments: any[] }>(`/students/finance/summary?${qs.toString()}`);
  },
};

// ─────────────────────────────────────────────────
// Student Attendance (Biometric + Manual Overrides)
// ─────────────────────────────────────────────────
export interface StudentAttendanceRow {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string | null;
  biometricEnrollId: string | null;
  classId: string;
  className: string;
  classSection: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  punchCount: number;
  source: 'BIOMETRIC' | 'MANUAL';
  status: 'PRESENT' | 'LATE' | 'ABSENT';
  deviceName: string | null;
  notes: string | null;
  isManual: boolean;
}

export interface StudentAttendanceResponse {
  rows: StudentAttendanceRow[];
  summary: {
    total: number;
    present: number;
    absent: number;
    late: number;
  };
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  classes: Array<{ id: string; name: string; section: string }>;
  filters: {
    startDate: string;
    endDate: string;
  };
}

export const studentAttendanceApi = {
  getAll: (params?: {
    startDate?: string;
    endDate?: string;
    classId?: string;
    status?: 'ALL' | 'PRESENT' | 'ABSENT' | 'LATE';
    search?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.startDate) qs.set('startDate', params.startDate);
    if (params?.endDate) qs.set('endDate', params.endDate);
    if (params?.classId) qs.set('classId', params.classId);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return request<StudentAttendanceResponse>(`/students/attendance${query ? `?${query}` : ''}`);
  },
  saveManual: (data: {
    studentId: string;
    date: string;
    checkIn?: string | null;
    checkOut?: string | null;
    status: 'PRESENT' | 'LATE' | 'ABSENT';
    notes?: string | null;
  }) =>
    request<any>('/students/attendance/manual', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

// ─────────────────────────────────────────────────
// Overtime Management & Approval
// ─────────────────────────────────────────────────
export interface OvertimeRequestRow {
  id: string;
  employeeId: string;
  date: string;
  hours: number;
  rateMultiplier: number;
  reason: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requestedById: string;
  approvedById: string | null;
  approvedAt: string | null;
  rejectionNote: string | null;
  createdAt: string;
  updatedAt: string;
  employee?: {
    id: string;
    employeeId: string;
    firstName: string;
    lastName: string;
    jobTitle: string;
    avatar?: string | null;
    departmentId: string;
    department?: { id: string; name: string } | null;
  };
  requestedBy?: { id: string; firstName: string; lastName: string } | null;
  approvedBy?: { id: string; firstName: string; lastName: string } | null;
}

export interface OvertimeListResponse {
  records: OvertimeRequestRow[];
  summary: {
    pendingCount: number;
    approvedCount: number;
    totalApprovedHours: number;
    totalPendingHours: number;
    totalHours: number;
  };
  cycleConfig: {
    mode: 'CALENDAR' | 'CUSTOM';
    startDay: number;
    endDay: number;
    startKey: string;
    endKey: string;
  };
  permissions: {
    canApprove: boolean;
    canCreate: boolean;
    departmentLockedId: string | null;
  };
}

export const overtimeApi = {
  getAll: (params?: {
    month?: number;
    year?: number;
    status?: string;
    departmentId?: string;
    employeeId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.month) qs.set('month', String(params.month));
    if (params?.year) qs.set('year', String(params.year));
    if (params?.status) qs.set('status', params.status);
    if (params?.departmentId) qs.set('departmentId', params.departmentId);
    if (params?.employeeId) qs.set('employeeId', params.employeeId);
    const query = qs.toString();
    return request<OvertimeListResponse>(`/overtime${query ? `?${query}` : ''}`);
  },
  create: (data: {
    employeeId: string;
    date: string;
    hours: number;
    rateMultiplier: number;
    reason?: string | null;
  }) =>
    request<OvertimeRequestRow>('/overtime', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  approve: (id: string) =>
    request<OvertimeRequestRow>(`/overtime/${id}/approve`, {
      method: 'PATCH',
    }),
  reject: (id: string, rejectionNote?: string) =>
    request<OvertimeRequestRow>(`/overtime/${id}/reject`, {
      method: 'PATCH',
      body: JSON.stringify({ rejectionNote: rejectionNote || null }),
    }),
  remove: (id: string) =>
    request<{ success: boolean; id: string }>(`/overtime/${id}`, {
      method: 'DELETE',
    }),
};

