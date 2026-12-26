import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Fingerprint,
  Users,
  Clock,
  RefreshCw,
  Search,
  ArrowUpRight,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  X,
  Loader2,
  SlidersHorizontal,
  Download,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import {
  biometricApi,
  BiometricPunchRow,
  EmployeeBiometricRow,
} from '../services/api';
import { toast } from '../lib/toast';
import BiometricEnrollModal from '../components/BiometricEnrollModal';

type ActiveTab = 'punches' | 'employees';
type SortDir = 'asc' | 'desc';
type PunchSortKey = 'punchTime' | 'employee' | 'device' | 'status';
type BioSortKey = 'employee' | 'enrollId' | 'device' | 'privilege';

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
const LIVE_STORAGE_KEY = 'biometric_history_live_enabled';
const LIVE_POLL_INTERVAL_MS = 5_000;
const FLASH_DURATION_MS = 3_200;

function readInitialLiveEnabled(): boolean {
  try {
    const saved = window.localStorage.getItem(LIVE_STORAGE_KEY);
    if (saved === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

function getPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, 'ellipsis', total];
  }
  if (current >= total - 3) {
    return [1, 'ellipsis', total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, 'ellipsis', current - 1, current, current + 1, 'ellipsis', total];
}

function toBioPhotoSrc(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) return trimmed;
  return `data:image/jpeg;base64,${trimmed}`;
}

function fmtBaghdadParts(iso: string | null | undefined): { date: string; time: string } {
  if (!iso) return { date: '—', time: '' };
  const d = new Date(iso);
  if (isNaN(d.getTime()) || d.getFullYear() < 2000) return { date: '—', time: '' };
  const date = d.toLocaleDateString('en-GB', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const time = d.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Baghdad',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return { date, time };
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '؟';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`;
}

interface HoverPreviewState {
  src: string;
  name: string;
  rect: DOMRect;
}

function EmployeeAvatar({
  bioPhotoBase64,
  avatar,
  name,
  muted,
}: {
  bioPhotoBase64?: string | null;
  avatar?: string | null;
  name: string;
  muted?: boolean;
}) {
  const [bioFailed, setBioFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [hoverPreview, setHoverPreview] = useState<HoverPreviewState | null>(null);

  const bioSrc = !bioFailed ? toBioPhotoSrc(bioPhotoBase64) : null;
  const fallbackAvatarSrc = !avatarFailed && avatar ? avatar : null;
  const displaySrc = bioSrc || fallbackAvatarSrc;

  useEffect(() => {
    setBioFailed(false);
  }, [bioPhotoBase64]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatar]);

  useEffect(() => {
    if (!hoverPreview) return;
    const hide = () => setHoverPreview(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [hoverPreview]);

  const handleMouseEnter = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!bioSrc) return;
      setHoverPreview({
        src: bioSrc,
        name,
        rect: e.currentTarget.getBoundingClientRect(),
      });
    },
    [bioSrc, name],
  );

  const handleMouseLeave = useCallback(() => {
    setHoverPreview(null);
  }, []);

  const handleImgError = () => {
    setHoverPreview(null);
    if (bioSrc) setBioFailed(true);
    else setAvatarFailed(true);
  };

  // Compute viewport-safe fixed position for the w-44 h-44 (176px) preview
  let previewStyle: React.CSSProperties | null = null;
  if (hoverPreview) {
    const PREVIEW_SIZE = 176;
    const GAP = 10;
    const MARGIN = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Prefer opening to the left side of the thumbnail in RTL; flip right if clipped
    let left = hoverPreview.rect.left - PREVIEW_SIZE - GAP;
    if (left < MARGIN) {
      left = hoverPreview.rect.right + GAP;
    }
    if (left + PREVIEW_SIZE > vw - MARGIN) {
      left = Math.max(MARGIN, vw - PREVIEW_SIZE - MARGIN);
    }

    let top = hoverPreview.rect.top + hoverPreview.rect.height / 2 - PREVIEW_SIZE / 2;
    top = Math.max(MARGIN, Math.min(vh - PREVIEW_SIZE - MARGIN, top));

    previewStyle = { top, left };
  }

  return (
    <>
      <div
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={`relative h-9 w-9 rounded-lg flex-shrink-0 overflow-hidden ${
          bioSrc ? 'cursor-zoom-in' : ''
        }`}
      >
        {displaySrc ? (
          <img
            src={displaySrc}
            alt={name}
            onError={handleImgError}
            className="h-9 w-9 rounded-lg object-cover object-top border border-slate-200/80 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 transition-transform duration-150 hover:scale-105"
          />
        ) : (
          <div
            className={`h-9 w-9 rounded-lg flex items-center justify-center text-xs font-semibold border ${
              muted
                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200/70 dark:border-rose-900/60'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700'
            }`}
          >
            {getInitials(name)}
          </div>
        )}
      </div>

      {hoverPreview &&
        previewStyle &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={previewStyle}
            className="fixed z-[9999] pointer-events-none transition-all duration-150 ease-out"
          >
            <img
              src={hoverPreview.src}
              alt={hoverPreview.name}
              className="w-44 h-44 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 object-cover object-top"
            />
          </div>,
          document.body,
        )}
    </>
  );
}

function DotBadge({
  tone,
  label,
}: {
  tone: 'emerald' | 'amber' | 'rose' | 'slate' | 'blue' | 'violet' | 'cyan';
  label: string;
}) {
  const styles: Record<typeof tone, { wrap: string; dot: string }> = {
    emerald: {
      wrap: 'bg-emerald-50/80 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
      dot: 'bg-emerald-500',
    },
    amber: {
      wrap: 'bg-amber-50/80 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
      dot: 'bg-amber-500',
    },
    rose: {
      wrap: 'bg-rose-50/80 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60',
      dot: 'bg-rose-500',
    },
    slate: {
      wrap: 'bg-slate-50 text-slate-600 border-slate-200/80 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700',
      dot: 'bg-slate-400',
    },
    blue: {
      wrap: 'bg-blue-50/80 text-blue-700 border-blue-200/80 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900/60',
      dot: 'bg-blue-500',
    },
    violet: {
      wrap: 'bg-violet-50/80 text-violet-700 border-violet-200/80 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900/60',
      dot: 'bg-violet-500',
    },
    cyan: {
      wrap: 'bg-cyan-50/80 text-cyan-700 border-cyan-200/80 dark:bg-cyan-950/40 dark:text-cyan-300 dark:border-cyan-900/60',
      dot: 'bg-cyan-500',
    },
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${styles[tone].wrap}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${styles[tone].dot}`} />
      {label}
    </span>
  );
}

function getPunchStatusMeta(punch: BiometricPunchRow): {
  tone: 'emerald' | 'amber' | 'rose' | 'slate';
  label: string;
  rank: number;
} {
  if (!punch.processed) {
    if (punch.error === 'UNMAPPED_ENROLL_ID') {
      return { tone: 'rose', label: 'ID نەناسراوە', rank: 4 };
    }
    return { tone: 'amber', label: punch.error || 'چاوەڕوانە', rank: 3 };
  }
  if (punch.error === 'DUPLICATE_COOLDOWN') {
    return { tone: 'slate', label: 'دووبارە (٦٠ چرکە)', rank: 2 };
  }
  if (punch.error === 'ALREADY_CLOCKED_OUT') {
    return { tone: 'amber', label: 'پێشتر دەرچووە', rank: 2 };
  }
  if (punch.error) {
    return { tone: 'amber', label: punch.error, rank: 3 };
  }
  return { tone: 'emerald', label: 'تۆمارکرا', rank: 1 };
}

function formatVerifyMode(verifyMode: number | null | undefined): string {
  switch (verifyMode) {
    case 0:
      return 'پاسۆرد';
    case 1:
      return 'پەنجەمۆر';
    case 2:
      return 'کارت';
    case 3:
      return 'پاسۆرد';
    case 4:
      return 'کارت';
    case 15:
      return 'ڕوخسار (VL)';
    case 25:
      return 'دەست (Palm)';
    default:
      return verifyMode != null ? `شێواز ${verifyMode}` : '—';
  }
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <ArrowUpDown className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600" />;
  return dir === 'asc' ? (
    <ArrowUp className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
  ) : (
    <ArrowDown className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
  );
}

function getBaghdadDateSlug(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function fmtBaghdadFullNow(): string {
  return new Date().toLocaleString('en-GB', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatFpLabel(b: EmployeeBiometricRow): string {
  if (!b.hasFingerprint) return '—';
  return `${b.fingerprintCount}${b.fpVersion ? ` · v${b.fpVersion}` : ''}`;
}

function formatFaceLabel(b: EmployeeBiometricRow): string {
  const hasAny = b.hasFace || b.hasVlFace || b.hasBioPhoto || Boolean(b.bioPhotoBase64);
  if (!hasAny) return '—';
  if (b.faceVersion) return `v${b.faceVersion.replace(/^v/i, '')}`;
  if (b.faceMajorVer) return `v${b.faceMajorVer}`;
  return 'هەیە';
}

function formatPalmLabel(b: EmployeeBiometricRow): string {
  if (!b.hasPalm) return '—';
  return `${b.palmCount || 1}`;
}

function formatVlFaceLabel(b: EmployeeBiometricRow): string {
  const hasAny = b.hasVlFace || b.hasBioPhoto || Boolean(b.bioPhotoBase64);
  if (!hasAny) return '—';
  if (b.vlFaceVersion) return `v${b.vlFaceVersion.replace(/^v/i, '')}`;
  return 'هەیە';
}

interface PdfBadgeCell {
  text: string;
  tone?: 'emerald' | 'amber' | 'rose' | 'slate' | 'blue' | 'violet' | 'cyan';
}

function printRtlReport(opts: {
  title: string;
  headers: string[];
  rows: Array<Array<string | PdfBadgeCell>>;
  filterSummary: string[];
  totalCount: number;
}) {
  const fontUrl = `${window.location.origin}/Rudaw.ttf`;
  const printedAt = fmtBaghdadFullNow();

  const badgeColors: Record<NonNullable<PdfBadgeCell['tone']>, { bg: string; fg: string; border: string; dot: string }> = {
    emerald: { bg: '#ecfdf5', fg: '#047857', border: '#a7f3d0', dot: '#10b981' },
    amber: { bg: '#fffbeb', fg: '#b45309', border: '#fde68a', dot: '#f59e0b' },
    rose: { bg: '#fff1f2', fg: '#be123c', border: '#fecdd3', dot: '#f43f5e' },
    slate: { bg: '#f8fafc', fg: '#475569', border: '#e2e8f0', dot: '#94a3b8' },
    blue: { bg: '#eff6ff', fg: '#1d4ed8', border: '#bfdbfe', dot: '#3b82f6' },
    violet: { bg: '#f5f3ff', fg: '#6d28d9', border: '#ddd6fe', dot: '#8b5cf6' },
    cyan: { bg: '#ecfeff', fg: '#0e7490', border: '#a5f3fc', dot: '#06b6d4' },
  };

  const renderCell = (cell: string | PdfBadgeCell): string => {
    if (typeof cell === 'string') {
      return `<td>${escapeHtml(cell || '—')}</td>`;
    }
    if (!cell.tone) {
      return `<td>${escapeHtml(cell.text || '—')}</td>`;
    }
    const c = badgeColors[cell.tone];
    return `<td><span class="badge" style="background:${c.bg};color:${c.fg};border-color:${c.border};"><span class="dot" style="background:${c.dot};"></span>${escapeHtml(cell.text)}</span></td>`;
  };

  const filterHtml =
    opts.filterSummary.length > 0
      ? `<div class="filters">${opts.filterSummary
          .map((f) => `<span class="filter-chip">${escapeHtml(f)}</span>`)
          .join('')}</div>`
      : '';

  const html = `<!doctype html>
<html lang="ku" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(opts.title)}</title>
<style>
  @font-face {
    font-family: 'Rudaw';
    src: url('${fontUrl}') format('truetype');
    font-weight: normal;
    font-style: normal;
    font-display: swap;
  }
  @page {
    size: A4 landscape;
    margin: 12mm;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  body {
    margin: 0;
    padding: 0;
    font-family: 'Rudaw', 'Vazirmatn', 'Inter', sans-serif;
    color: #0f172a;
    background: #ffffff;
    direction: rtl;
    font-size: 11px;
    line-height: 1.5;
  }
  .report-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    padding-bottom: 12px;
    margin-bottom: 12px;
    border-bottom: 1.5px solid #e2e8f0;
  }
  .title {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    color: #0f172a;
  }
  .subtitle {
    margin: 2px 0 0;
    font-size: 11px;
    color: #64748b;
  }
  .meta {
    text-align: left;
    font-size: 10.5px;
    color: #475569;
    line-height: 1.7;
    white-space: nowrap;
  }
  .meta strong {
    color: #0f172a;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 12px;
  }
  .filter-chip {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 10px;
    background: #f1f5f9;
    color: #334155;
    border: 1px solid #e2e8f0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: auto;
  }
  thead {
    display: table-header-group;
  }
  tr {
    break-inside: avoid;
    page-break-inside: avoid;
  }
  th {
    background: #f8fafc;
    color: #475569;
    font-size: 10px;
    font-weight: 700;
    text-align: right;
    padding: 8px 9px;
    border: 1px solid #cbd5e1;
    white-space: nowrap;
  }
  td {
    padding: 7px 9px;
    border: 1px solid #e2e8f0;
    text-align: right;
    font-size: 10.5px;
    color: #1e293b;
    vertical-align: middle;
  }
  tbody tr:nth-child(even) td {
    background: #fafbfc;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 1.5px 8px;
    border-radius: 999px;
    border: 1px solid;
    font-size: 9.5px;
    font-weight: 600;
    white-space: nowrap;
  }
  .dot {
    width: 5px;
    height: 5px;
    border-radius: 999px;
    display: inline-block;
    flex-shrink: 0;
  }
  .num {
    font-variant-numeric: tabular-nums;
  }
</style>
</head>
<body>
  <div class="report-header">
    <div>
      <h1 class="title">${escapeHtml(opts.title)}</h1>
      <p class="subtitle">Smart-HR — ڕاپۆرتی پەنجەمۆر</p>
    </div>
    <div class="meta">
      <div>کاتی چاپکردن: <strong class="num" dir="ltr">${escapeHtml(printedAt)}</strong></div>
      <div>کۆی تۆمارەکان: <strong class="num">${opts.totalCount}</strong></div>
    </div>
  </div>
  ${filterHtml}
  <table>
    <thead>
      <tr>
        ${opts.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}
      </tr>
    </thead>
    <tbody>
      ${opts.rows.map((r) => `<tr>${r.map(renderCell).join('')}</tr>`).join('')}
    </tbody>
  </table>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 500);
  };

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    cleanup();
    throw new Error('Could not initialize print frame');
  }

  doc.open();
  doc.write(html);
  doc.close();

  const win = iframe.contentWindow;
  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    win.addEventListener('afterprint', cleanup, { once: true });
    win.focus();
    win.print();
    window.setTimeout(cleanup, 60_000);
  };

  const fontsReady = (doc as Document & { fonts?: FontFaceSet }).fonts?.ready;
  if (fontsReady) {
    Promise.race([fontsReady, new Promise((resolve) => window.setTimeout(resolve, 1800))]).then(
      () => window.setTimeout(triggerPrint, 80),
    );
  } else {
    window.setTimeout(triggerPrint, 350);
  }
}

const CONTROL_CLS =
  'h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 focus:border-slate-400 dark:focus:border-slate-500 transition-colors';

export default function BiometricHistory() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('punches');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  // Silent live auto-refresh state
  const [liveEnabled, setLiveEnabled] = useState<boolean>(() =>
    typeof window !== 'undefined' ? readInitialLiveEnabled() : true,
  );
  const [isDocumentHidden, setIsDocumentHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [flashPunchIds, setFlashPunchIds] = useState<Set<string>>(() => new Set());
  const seenPunchIdsRef = useRef<Set<string> | null>(null);
  const lastPunchFilterKeyRef = useRef<string>('');
  const flashTimersRef = useRef<number[]>([]);

  // Shared pagination state (resets on filter/tab change)
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Shared department filter (works across both tabs)
  const [departmentFilter, setDepartmentFilter] = useState('');

  // Punches tab filters & sort
  const [punchSearch, setPunchSearch] = useState('');
  const [punchDeviceFilter, setPunchDeviceFilter] = useState('');
  const [punchStatusFilter, setPunchStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [punchSort, setPunchSort] = useState<{ key: PunchSortKey; dir: SortDir }>({
    key: 'punchTime',
    dir: 'desc',
  });

  // Employee Biometrics tab filters, sort & selection
  const [bioSearch, setBioSearch] = useState('');
  const [bioDeviceFilter, setBioDeviceFilter] = useState('');
  const [bioTypeFilter, setBioTypeFilter] = useState('');
  const [bioSort, setBioSort] = useState<{ key: BioSortKey; dir: SortDir }>({
    key: 'enrollId',
    dir: 'asc',
  });
  const [selectedEnrollIds, setSelectedEnrollIds] = useState<string[]>([]);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [targetDeviceSns, setTargetDeviceSns] = useState<string[]>([]);
  const [includeBiometrics, setIncludeBiometrics] = useState(true);
  const [enrollTarget, setEnrollTarget] = useState<{
    id: string;
    name: string;
    enrollId?: string | null;
  } | null>(null);

  useEffect(() => {
    setPage(1);
  }, [
    activeTab,
    pageSize,
    departmentFilter,
    punchSearch,
    punchDeviceFilter,
    punchStatusFilter,
    dateFrom,
    dateTo,
    bioSearch,
    bioDeviceFilter,
    bioTypeFilter,
  ]);

  // Escape closes sync modal
  useEffect(() => {
    if (!syncModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSyncModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [syncModalOpen]);

  // Close export dropdown on outside click or Escape
  useEffect(() => {
    if (!exportMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [exportMenuOpen]);

  // Persist live mode toggle
  useEffect(() => {
    try {
      window.localStorage.setItem(LIVE_STORAGE_KEY, liveEnabled ? 'true' : 'false');
    } catch {
      // Ignore storage errors (private browsing, quota, etc.)
    }
  }, [liveEnabled]);

  // Cleanup flash timers on unmount
  useEffect(() => {
    return () => {
      for (const timer of flashTimersRef.current) {
        window.clearTimeout(timer);
      }
      flashTimersRef.current = [];
    };
  }, []);

  const isAnyOverlayOpen =
    Boolean(enrollTarget) || syncModalOpen || filtersOpen || exportMenuOpen;
  const shouldPollLive = liveEnabled && !isDocumentHidden && !isAnyOverlayOpen;

  const punchQueryParams = useMemo(
    () => ({
      deviceSn: punchDeviceFilter,
      processed: punchStatusFilter,
      search: punchSearch.trim(),
      from: dateFrom,
      to: dateTo,
    }),
    [punchDeviceFilter, punchStatusFilter, punchSearch, dateFrom, dateTo],
  );
  const punchFilterKey = useMemo(() => JSON.stringify(punchQueryParams), [punchQueryParams]);

  // Queries
  const devicesQuery = useQuery({
    queryKey: ['biometric-devices'],
    queryFn: () => biometricApi.getDevices(),
    refetchInterval: shouldPollLive ? 30_000 : false,
    refetchIntervalInBackground: false,
  });

  const punchesQuery = useQuery({
    queryKey: ['biometric-punches-history', punchQueryParams],
    queryFn: () =>
      biometricApi.getPunches({
        deviceSn: punchQueryParams.deviceSn || undefined,
        processed: punchQueryParams.processed || undefined,
        search: punchQueryParams.search || undefined,
        from: punchQueryParams.from || undefined,
        to: punchQueryParams.to || undefined,
        limit: 500,
      }),
    placeholderData: (prev) => prev,
    refetchInterval:
      shouldPollLive && activeTab === 'punches' ? LIVE_POLL_INTERVAL_MS : false,
    refetchIntervalInBackground: false,
    enabled: activeTab === 'punches',
  });

  const biometricsQuery = useQuery({
    queryKey: ['biometric-employees'],
    queryFn: () => biometricApi.getEmployeeBiometrics(),
    placeholderData: (prev) => prev,
    refetchInterval:
      shouldPollLive && activeTab === 'employees' ? LIVE_POLL_INTERVAL_MS : false,
    refetchIntervalInBackground: false,
    enabled: activeTab === 'employees',
  });

  // Track tab visibility and immediately refetch when returning to a visible tab in live mode
  useEffect(() => {
    const onVisibilityChange = () => {
      const hidden = document.hidden;
      setIsDocumentHidden(hidden);
      if (!hidden && liveEnabled && !isAnyOverlayOpen) {
        if (activeTab === 'punches') {
          queryClient.invalidateQueries({ queryKey: ['biometric-punches-history'] });
        } else {
          queryClient.invalidateQueries({ queryKey: ['biometric-employees'] });
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [activeTab, liveEnabled, isAnyOverlayOpen, queryClient]);

  const syncMutation = useMutation({
    mutationFn: () =>
      biometricApi.syncUsers({
        deviceSns: targetDeviceSns,
        enrollIds: selectedEnrollIds.length > 0 ? selectedEnrollIds : undefined,
        includeBiometrics,
      }),
    onSuccess: (res) => {
      toast.success(
        `${res.queuedCount} فەرمان نێردرایە ڕیز بۆ ${res.userCount} کارمەند لەسەر ${res.deviceCount} ئامێر`,
      );
      setSyncModalOpen(false);
      setTargetDeviceSns([]);
      queryClient.invalidateQueries({ queryKey: ['biometric-commands'] });
      queryClient.invalidateQueries({ queryKey: ['biometric-devices'] });
    },
    onError: (err: any) => toast.error(err?.message || 'هاوکاتکردن سەرکەوتوو نەبوو'),
  });

  const devices = devicesQuery.data || [];
  const allPunches = punchesQuery.data || [];
  const allBios = biometricsQuery.data || [];

  // Highlight newly arrived punches on Tab 1 during live polling
  useEffect(() => {
    if (activeTab !== 'punches') return;
    if (punchesQuery.isPlaceholderData || !punchesQuery.data) return;

    if (lastPunchFilterKeyRef.current !== punchFilterKey) {
      lastPunchFilterKeyRef.current = punchFilterKey;
      seenPunchIdsRef.current = new Set(punchesQuery.data.map((p) => p.id));
      setFlashPunchIds(new Set());
      return;
    }

    if (!seenPunchIdsRef.current) {
      seenPunchIdsRef.current = new Set(punchesQuery.data.map((p) => p.id));
      return;
    }

    const newlyArrived: string[] = [];
    for (const p of punchesQuery.data) {
      if (!seenPunchIdsRef.current.has(p.id)) {
        seenPunchIdsRef.current.add(p.id);
        newlyArrived.push(p.id);
      }
    }

    if (newlyArrived.length > 0) {
      setFlashPunchIds((prev) => {
        const next = new Set(prev);
        for (const id of newlyArrived) next.add(id);
        return next;
      });
      const timerId = window.setTimeout(() => {
        setFlashPunchIds((prev) => {
          const next = new Set(prev);
          for (const id of newlyArrived) next.delete(id);
          return next;
        });
        flashTimersRef.current = flashTimersRef.current.filter((t) => t !== timerId);
      }, FLASH_DURATION_MS);
      flashTimersRef.current.push(timerId);
    }
  }, [activeTab, punchesQuery.data, punchesQuery.isPlaceholderData, punchFilterKey]);

  const departmentOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of allPunches) {
      const dept = p.employee?.department;
      if (dept?.id && dept?.name) map.set(dept.id, dept.name);
    }
    for (const b of allBios) {
      const dept = b.employee?.department;
      if (dept?.id && dept?.name) map.set(dept.id, dept.name);
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allPunches, allBios]);

  const deviceNameBySn = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of devices) map.set(d.serialNumber, d.name);
    return map;
  }, [devices]);

  const resolveDeviceName = (sn: string | null | undefined, explicitName?: string | null) => {
    if (!sn) return '—';
    return explicitName || deviceNameBySn.get(sn) || sn;
  };

  // Filtered & sorted punches
  const sortedPunches = useMemo(() => {
    const copy = departmentFilter
      ? allPunches.filter((p) => p.employee?.department?.id === departmentFilter)
      : [...allPunches];
    const dir = punchSort.dir === 'asc' ? 1 : -1;
    copy.sort((a, b) => {
      switch (punchSort.key) {
        case 'punchTime':
          return (new Date(a.punchTime).getTime() - new Date(b.punchTime).getTime()) * dir;
        case 'employee': {
          const na = a.employee ? `${a.employee.firstName} ${a.employee.lastName}` : a.enrollId;
          const nb = b.employee ? `${b.employee.firstName} ${b.employee.lastName}` : b.enrollId;
          return na.localeCompare(nb) * dir;
        }
        case 'device':
          return (
            resolveDeviceName(a.deviceSn, a.deviceName).localeCompare(
              resolveDeviceName(b.deviceSn, b.deviceName),
            ) * dir
          );
        case 'status':
          return (getPunchStatusMeta(a).rank - getPunchStatusMeta(b).rank) * dir;
        default:
          return 0;
      }
    });
    return copy;
  }, [allPunches, departmentFilter, punchSort, deviceNameBySn]);

  // Filtered & sorted employee biometrics
  const filteredSortedBios = useMemo(() => {
    const q = bioSearch.trim().toLowerCase();
    const list = allBios.filter((b: EmployeeBiometricRow) => {
      if (departmentFilter && b.employee?.department?.id !== departmentFilter) return false;
      if (bioDeviceFilter && b.sourceDeviceSn !== bioDeviceFilter) return false;
      const hasAnyFace = b.hasFace || b.hasVlFace || b.hasBioPhoto || Boolean(b.bioPhotoBase64);
      if (bioTypeFilter === 'fp' && !b.hasFingerprint) return false;
      if (bioTypeFilter === 'face' && !hasAnyFace) return false;
      if (bioTypeFilter === 'palm' && !b.hasPalm) return false;
      if (bioTypeFilter === 'none' && (b.hasFingerprint || hasAnyFace || b.hasPalm)) {
        return false;
      }
      if (q) {
        const empName = b.employee ? `${b.employee.firstName} ${b.employee.lastName}` : b.name || '';
        const dept = b.employee?.department?.name || '';
        const hay = `${empName} ${b.enrollId} ${b.cardNo || ''} ${dept}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const dir = bioSort.dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      switch (bioSort.key) {
        case 'enrollId': {
          const na = Number(a.enrollId);
          const nb = Number(b.enrollId);
          if (Number.isFinite(na) && Number.isFinite(nb)) return (na - nb) * dir;
          return a.enrollId.localeCompare(b.enrollId) * dir;
        }
        case 'employee': {
          const na = a.employee ? `${a.employee.firstName} ${a.employee.lastName}` : a.name || '';
          const nb = b.employee ? `${b.employee.firstName} ${b.employee.lastName}` : b.name || '';
          return na.localeCompare(nb) * dir;
        }
        case 'device':
          return (
            resolveDeviceName(a.sourceDeviceSn, a.deviceName).localeCompare(
              resolveDeviceName(b.sourceDeviceSn, b.deviceName),
            ) * dir
          );
        case 'privilege':
          return ((a.privilege || 0) - (b.privilege || 0)) * dir;
        default:
          return 0;
      }
    });
    return list;
  }, [allBios, departmentFilter, bioSearch, bioDeviceFilter, bioTypeFilter, bioSort, deviceNameBySn]);

  // Pagination calculations
  const totalItems = activeTab === 'punches' ? sortedPunches.length : filteredSortedBios.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const rangeStart = totalItems === 0 ? 0 : startIdx + 1;
  const rangeEnd = totalItems === 0 ? 0 : Math.min(startIdx + pageSize, totalItems);
  const pageNumbers = useMemo(
    () => getPageNumbers(safePage, totalPages),
    [safePage, totalPages],
  );

  const pagedPunches = useMemo(
    () => sortedPunches.slice(startIdx, startIdx + pageSize),
    [sortedPunches, startIdx, pageSize],
  );
  const pagedBios = useMemo(
    () => filteredSortedBios.slice(startIdx, startIdx + pageSize),
    [filteredSortedBios, startIdx, pageSize],
  );

  // Selection helpers (biometrics tab)
  const allFilteredSelected =
    filteredSortedBios.length > 0 &&
    filteredSortedBios.every((b) => selectedEnrollIds.includes(b.enrollId));

  const toggleAllBios = () => {
    if (allFilteredSelected) {
      setSelectedEnrollIds([]);
    } else {
      setSelectedEnrollIds(filteredSortedBios.map((b) => b.enrollId));
    }
  };

  const toggleEnrollId = (pin: string) => {
    setSelectedEnrollIds((prev) =>
      prev.includes(pin) ? prev.filter((x) => x !== pin) : [...prev, pin],
    );
  };

  const toggleTargetDevice = (sn: string) => {
    setTargetDeviceSns((prev) =>
      prev.includes(sn) ? prev.filter((x) => x !== sn) : [...prev, sn],
    );
  };

  const togglePunchSort = (key: PunchSortKey) => {
    setPunchSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'punchTime' ? 'desc' : 'asc' },
    );
  };

  const toggleBioSort = (key: BioSortKey) => {
    setBioSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' },
    );
  };

  const activePunchFilterCount = [
    Boolean(departmentFilter),
    Boolean(punchSearch.trim()),
    Boolean(punchDeviceFilter),
    Boolean(punchStatusFilter),
    Boolean(dateFrom),
    Boolean(dateTo),
  ].filter(Boolean).length;

  const activeBioFilterCount = [
    Boolean(departmentFilter),
    Boolean(bioSearch.trim()),
    Boolean(bioDeviceFilter),
    Boolean(bioTypeFilter),
  ].filter(Boolean).length;

  const activeFilterCount =
    activeTab === 'punches' ? activePunchFilterCount : activeBioFilterCount;
  const hasActiveFilters = activeFilterCount > 0;

  const clearPunchFilters = () => {
    setDepartmentFilter('');
    setPunchSearch('');
    setPunchDeviceFilter('');
    setPunchStatusFilter('');
    setDateFrom('');
    setDateTo('');
  };

  const clearBioFilters = () => {
    setDepartmentFilter('');
    setBioSearch('');
    setBioDeviceFilter('');
    setBioTypeFilter('');
  };

  const isLoading = activeTab === 'punches' ? punchesQuery.isLoading : biometricsQuery.isLoading;

  const handleRefresh = async () => {
    setManualRefreshing(true);
    try {
      await Promise.all([
        devicesQuery.refetch(),
        activeTab === 'punches' ? punchesQuery.refetch() : biometricsQuery.refetch(),
      ]);
    } finally {
      setManualRefreshing(false);
    }
  };

  const formatDeviceExport = (sn: string | null | undefined, explicitName?: string | null): string => {
    if (!sn) return '—';
    const label = resolveDeviceName(sn, explicitName);
    return label !== sn ? `${label} (${sn})` : sn;
  };

  const buildFilterSummary = (): string[] => {
    const items: string[] = [];
    if (departmentFilter) {
      const deptName = departmentOptions.find((d) => d.id === departmentFilter)?.name || departmentFilter;
      items.push(`بەش: ${deptName}`);
    }
    if (activeTab === 'punches') {
      if (punchSearch.trim()) items.push(`گەڕان: ${punchSearch.trim()}`);
      if (punchDeviceFilter) items.push(`ئامێر: ${deviceNameBySn.get(punchDeviceFilter) || punchDeviceFilter}`);
      if (punchStatusFilter === 'true') items.push('بارودۆخ: چارەسەرکراو');
      if (punchStatusFilter === 'false') items.push('بارودۆخ: هەڵە / نەناسراو');
      if (dateFrom || dateTo) items.push(`بەروار: ${dateFrom || '...'} تا ${dateTo || '...'}`);
    } else {
      if (bioSearch.trim()) items.push(`گەڕان: ${bioSearch.trim()}`);
      if (bioDeviceFilter) items.push(`ئامێر: ${deviceNameBySn.get(bioDeviceFilter) || bioDeviceFilter}`);
      if (bioTypeFilter === 'fp') items.push('جۆر: پەنجەمۆر هەیە');
      if (bioTypeFilter === 'face') items.push('جۆر: ڕوخسار هەیە');
      if (bioTypeFilter === 'palm') items.push('جۆر: دەست (Palm) هەیە');
      if (bioTypeFilter === 'none') items.push('جۆر: بەبێ بایۆمەتری');
    }
    return items;
  };

  const handleExportExcel = async () => {
    setExportMenuOpen(false);
    if (totalItems === 0) return;
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const dateSlug = getBaghdadDateSlug();
      let rows: Array<Record<string, string>> = [];
      let sheetName = '';
      let fileName = '';

      if (activeTab === 'punches') {
        rows = sortedPunches.map((p) => {
          const dt = fmtBaghdadParts(p.punchTime);
          const verifyStr = formatVerifyMode(p.verifyMode);
          const verifyAndState =
            p.inOutState != null ? `${verifyStr} · State ${p.inOutState}` : verifyStr;
          return {
            'ناوی کارمەند': p.employee
              ? `${p.employee.firstName} ${p.employee.lastName}`
              : 'نەبەستراوەتەوە',
            'بەش': p.employee?.department?.name || '—',
            'Enroll ID': p.enrollId,
            'بەروار و کات (بەغدا)': dt.time ? `${dt.date} ${dt.time}` : dt.date,
            'ئامێر': formatDeviceExport(p.deviceSn, p.deviceName),
            'شێوازی ناسینەوە و دۆخ': verifyAndState,
            'بارودۆخ': getPunchStatusMeta(p).label,
          };
        });
        sheetName = 'مێژووی پەنجەمۆرەکان';
        fileName = `biometric-history-${dateSlug}.xlsx`;
      } else {
        rows = filteredSortedBios.map((b) => ({
          'ناوی کارمەند': b.employee
            ? `${b.employee.firstName} ${b.employee.lastName}`
            : b.name || '—',
          'بەش': b.employee?.department?.name || '—',
          'Enroll ID': b.enrollId,
          'Card NO': b.cardNo || '—',
          'پەنجەمۆر (FP)': formatFpLabel(b),
          'ڕوخسار (Face)': formatFaceLabel(b),
          'دەست (Palm)': formatPalmLabel(b),
          'VL Face': formatVlFaceLabel(b),
          'ئامێری تۆمارکردن': formatDeviceExport(b.sourceDeviceSn, b.deviceName),
          'ئاست': b.privilege === 14 ? 'Admin' : 'کارمەند',
        }));
        sheetName = 'بایۆمەتری کارمەندان';
        fileName = `employee-biometrics-${dateSlug}.xlsx`;
      }

      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!views'] = [{ rightToLeft: true }];

      const keys = Object.keys(rows[0] || {});
      ws['!cols'] = keys.map((key) => {
        const maxLen = Math.max(
          key.length,
          ...rows.map((r) => String(r[key] ?? '').length),
        );
        return { wch: Math.min(Math.max(maxLen + 6, 12), 42) };
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
      XLSX.writeFile(wb, fileName);
      toast.success(`فایلی Excel بە سەرکەوتوویی دەرهێنرا (${rows.length} تۆمار)`);
    } catch (err) {
      console.error('Excel export failed:', err);
      toast.error('دەرهێنان بۆ Excel سەرکەوتوو نەبوو');
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = () => {
    setExportMenuOpen(false);
    if (totalItems === 0) return;
    setExporting(true);
    try {
      const filterSummary = buildFilterSummary();
      if (activeTab === 'punches') {
        printRtlReport({
          title: 'مێژووی پەنجەمۆرەکان',
          headers: [
            'ناوی کارمەند',
            'بەش',
            'Enroll ID',
            'بەروار و کات (بەغدا)',
            'ئامێر',
            'شێوازی ناسینەوە و دۆخ',
            'بارودۆخ',
          ],
          rows: sortedPunches.map((p) => {
            const dt = fmtBaghdadParts(p.punchTime);
            const verifyStr = formatVerifyMode(p.verifyMode);
            const verifyAndState =
              p.inOutState != null ? `${verifyStr} · State ${p.inOutState}` : verifyStr;
            const status = getPunchStatusMeta(p);
            return [
              p.employee ? `${p.employee.firstName} ${p.employee.lastName}` : 'نەبەستراوەتەوە',
              p.employee?.department?.name || '—',
              p.enrollId,
              dt.time ? `${dt.date} ${dt.time}` : dt.date,
              formatDeviceExport(p.deviceSn, p.deviceName),
              verifyAndState,
              { text: status.label, tone: status.tone },
            ];
          }),
          filterSummary,
          totalCount: sortedPunches.length,
        });
      } else {
        printRtlReport({
          title: 'بایۆمەتری کارمەندان',
          headers: [
            'ناوی کارمەند',
            'بەش',
            'Enroll ID',
            'Card NO',
            'پەنجەمۆر (FP)',
            'ڕوخسار (Face)',
            'دەست (Palm)',
            'VL Face',
            'ئامێری تۆمارکردن',
            'ئاست',
          ],
          rows: filteredSortedBios.map((b) => [
            b.employee ? `${b.employee.firstName} ${b.employee.lastName}` : b.name || '—',
            b.employee?.department?.name || '—',
            b.enrollId,
            b.cardNo || '—',
            b.hasFingerprint ? { text: formatFpLabel(b), tone: 'emerald' } : '—',
            b.hasFace || b.hasVlFace || b.hasBioPhoto || Boolean(b.bioPhotoBase64)
              ? { text: formatFaceLabel(b), tone: 'blue' }
              : '—',
            b.hasPalm ? { text: formatPalmLabel(b), tone: 'violet' } : '—',
            b.hasVlFace || b.hasBioPhoto || Boolean(b.bioPhotoBase64)
              ? { text: formatVlFaceLabel(b), tone: 'cyan' }
              : '—',
            formatDeviceExport(b.sourceDeviceSn, b.deviceName),
            b.privilege === 14
              ? { text: 'Admin', tone: 'amber' }
              : { text: 'کارمەند', tone: 'slate' },
          ]),
          filterSummary,
          totalCount: filteredSortedBios.length,
        });
      }
    } catch (err) {
      console.error('PDF export failed:', err);
      toast.error('دەرهێنان بۆ PDF سەرکەوتوو نەبوو');
    } finally {
      setExporting(false);
    }
  };

  const renderDeviceCell = (sn: string | null | undefined, explicitName?: string | null) => {
    if (!sn) return <span className="text-slate-400">—</span>;
    const label = resolveDeviceName(sn, explicitName);
    return (
      <div className="leading-snug min-w-0">
        <div className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
          {label}
        </div>
        {label !== sn && (
          <div className="text-[11px] font-mono text-slate-400 tabular-nums" dir="ltr">
            {sn}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6" dir="rtl">
      {/* Single Crisp SaaS Card */}
      <div className="bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
        {/* Card Header: Title + Segmented Control + Compact Actions */}
        <div className="px-5 py-4 rounded-t-2xl border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center flex-shrink-0">
              <Fingerprint className="w-5 h-5 text-slate-700 dark:text-slate-200" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 leading-tight truncate">
              پەنجەمۆر
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
            {/* Segmented Control */}
            <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl inline-flex items-center">
              <button
                type="button"
                onClick={() => setActiveTab('punches')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'punches'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                مێژووی پەنجەمۆرەکان
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('employees')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'employees'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                بایۆمەتری کارمەندان
              </button>
            </div>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />

            {/* Compact Actions */}
            <div className="flex items-center gap-2">
              <div className="relative" ref={exportMenuRef}>
                <button
                  type="button"
                  disabled={totalItems === 0 || isLoading || exporting}
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  aria-expanded={exportMenuOpen}
                  aria-haspopup="menu"
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {exporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />
                  ) : (
                    <Download className="w-3.5 h-3.5 text-slate-500" />
                  )}
                  دەرهێنان
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                      exportMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {exportMenuOpen && (
                  <div
                    role="menu"
                    className="absolute top-full mt-1.5 end-0 z-40 min-w-[210px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-1.5"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleExportExcel}
                      className="w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-right transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span className="h-7 w-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                      </span>
                      <span>دەرهێنان بۆ Excel (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleExportPdf}
                      className="w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-right transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span className="h-7 w-7 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0">
                        <FileText className="w-3.5 h-3.5" />
                      </span>
                      <span>دەرهێنان بۆ PDF</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => navigate('/biometric')}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                ئامێرەکانی پەنجەمۆر
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => setLiveEnabled((prev) => !prev)}
                aria-pressed={liveEnabled}
                title={
                  liveEnabled
                    ? isAnyOverlayOpen || isDocumentHidden
                      ? 'نوێکردنەوەی خۆکار کاتییە وەستاوە (پەنجەرە/فلتەر کراوەیە)'
                      : 'نوێکردنەوەی خۆکاری هەر ٥ چرکە چالاکە'
                    : 'نوێکردنەوەی خۆکار ناچالاکە'
                }
                className={`h-9 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  liveEnabled
                    ? 'border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/60'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className="relative flex h-2 w-2 flex-shrink-0">
                  {liveEnabled && shouldPollLive && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  )}
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${
                      liveEnabled
                        ? shouldPollLive
                          ? 'bg-emerald-500'
                          : 'bg-emerald-400/70'
                        : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  />
                </span>
                <span>زیندوو (Live)</span>
              </button>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={manualRefreshing}
                title="نوێکردنەوە"
                aria-label="نوێکردنەوە"
                className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 flex-shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${manualRefreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible Filter Toggle Strip */}
        <div className="px-5 py-2.5 bg-slate-50/40 dark:bg-slate-800/20 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-3">
            {/* Right side (RTL start): bulk sync + department filter on employees tab */}
            <div className="flex flex-wrap items-center gap-2">
              {activeTab === 'employees' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetDeviceSns(devices.map((d) => d.serialNumber));
                      setSyncModalOpen(true);
                    }}
                    className="h-8 px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Users className="w-3.5 h-3.5" />
                    {selectedEnrollIds.length > 0
                      ? `ناردنی ${selectedEnrollIds.length} کارمەند`
                      : 'هاوکاتکردن بۆ ئامێرەکان'}
                  </button>
                  <select
                    value={departmentFilter}
                    onChange={(e) => setDepartmentFilter(e.target.value)}
                    aria-label="فلتەری بەشەکان"
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-slate-900/10 min-w-[130px]"
                  >
                    <option value="">هەموو بەشەکان</option>
                    {departmentOptions.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {hasActiveFilters && !filtersOpen && (
                <button
                  type="button"
                  onClick={activeTab === 'punches' ? clearPunchFilters : clearBioFilters}
                  className="h-8 px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  پاککردنەوە
                </button>
              )}
            </div>

            {/* Left side (RTL end): Filter toggle button + record count */}
            <div className="flex items-center gap-2.5 ms-auto">
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                {totalItems} تۆمار
              </span>
              <button
                type="button"
                onClick={() => setFiltersOpen((prev) => !prev)}
                aria-expanded={filtersOpen}
                className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  filtersOpen || hasActiveFilters
                    ? 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                فلتەر
                {hasActiveFilters && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[10px] font-semibold tabular-nums">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Expandable Filter Controls (Hidden by default) */}
          {filtersOpen && (
            <div className="pt-3 mt-2.5 border-t border-slate-100 dark:border-slate-800">
              {activeTab === 'punches' ? (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px] sm:max-w-[260px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 end-3 pointer-events-none" />
                    <input
                      type="text"
                      value={punchSearch}
                      onChange={(e) => setPunchSearch(e.target.value)}
                      placeholder="گەڕان بە ناو یان #ID..."
                      className={`${CONTROL_CLS} w-full pe-8`}
                    />
                  </div>

                  <select
                    value={departmentFilter}
                    onChange={(e) => setDepartmentFilter(e.target.value)}
                    className={`${CONTROL_CLS} min-w-[130px]`}
                    aria-label="فلتەری بەشەکان"
                  >
                    <option value="">هەموو بەشەکان</option>
                    {departmentOptions.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={punchDeviceFilter}
                    onChange={(e) => setPunchDeviceFilter(e.target.value)}
                    className={`${CONTROL_CLS} min-w-[140px]`}
                    aria-label="فلتەری ئامێر"
                  >
                    <option value="">هەموو ئامێرەکان</option>
                    {devices.map((d) => (
                      <option key={d.id} value={d.serialNumber}>
                        {d.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={punchStatusFilter}
                    onChange={(e) => setPunchStatusFilter(e.target.value)}
                    className={`${CONTROL_CLS} min-w-[130px]`}
                    aria-label="فلتەری بارودۆخ"
                  >
                    <option value="">هەموو بارودۆخەکان</option>
                    <option value="true">چارەسەرکراو</option>
                    <option value="false">هەڵە / نەناسراو</option>
                  </select>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      title="لە بەرواری"
                      aria-label="لە بەرواری"
                      dir="ltr"
                      className={`${CONTROL_CLS} tabular-nums`}
                    />
                    <span className="text-xs text-slate-400">—</span>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      title="تا بەرواری"
                      aria-label="تا بەرواری"
                      dir="ltr"
                      className={`${CONTROL_CLS} tabular-nums`}
                    />
                  </div>

                  {activePunchFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={clearPunchFilters}
                      className="h-9 px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      پاککردنەوە
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px] sm:max-w-[260px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 end-3 pointer-events-none" />
                    <input
                      type="text"
                      value={bioSearch}
                      onChange={(e) => setBioSearch(e.target.value)}
                      placeholder="گەڕان بە ناو یان #ID..."
                      className={`${CONTROL_CLS} w-full pe-8`}
                    />
                  </div>

                  <select
                    value={bioDeviceFilter}
                    onChange={(e) => setBioDeviceFilter(e.target.value)}
                    className={`${CONTROL_CLS} min-w-[140px]`}
                    aria-label="فلتەری ئامێر"
                  >
                    <option value="">هەموو ئامێرەکان</option>
                    {devices.map((d) => (
                      <option key={d.id} value={d.serialNumber}>
                        {d.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={bioTypeFilter}
                    onChange={(e) => setBioTypeFilter(e.target.value)}
                    className={`${CONTROL_CLS} min-w-[130px]`}
                    aria-label="فلتەری بایۆمەتری"
                  >
                    <option value="">هەموو جۆرەکان</option>
                    <option value="fp">پەنجەمۆر هەیە</option>
                    <option value="face">ڕوخسار هەیە</option>
                    <option value="palm">دەست (Palm) هەیە</option>
                    <option value="none">بەبێ بایۆمەتری</option>
                  </select>

                  {activeBioFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={clearBioFilters}
                      className="h-9 px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      پاککردنەوە
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Table Content */}
        {isLoading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2.5 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
            <span className="text-xs">خەریکی هێنانی داتایە...</span>
          </div>
        ) : totalItems === 0 ? (
          <div className="py-20 px-6 flex flex-col items-center justify-center text-center">
            <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-3">
              {activeTab === 'punches' ? (
                <Clock className="w-5 h-5 text-slate-400" />
              ) : (
                <Users className="w-5 h-5 text-slate-400" />
              )}
            </div>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {activeTab === 'punches'
                ? 'هیچ تۆمارێکی پەنجەمۆر نەدۆزرایەوە'
                : 'هیچ کارمەندێکی بەستراو بە بایۆمەتری نەدۆزرایەوە'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {hasActiveFilters
                ? 'فلتەرەکان بگۆڕە یان پاکیان بکەرەوە بۆ بینینی هەموو تۆمارەکان'
                : 'کاتێک ئامێرەکان داتا دەنێرن لێرە دەردەکەون'}
            </p>
          </div>
        ) : activeTab === 'punches' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 whitespace-nowrap">
                  <th className="py-3 px-4 font-medium">
                    <button
                      type="button"
                      onClick={() => togglePunchSort('employee')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      کارمەند
                      <SortIcon active={punchSort.key === 'employee'} dir={punchSort.dir} />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium">
                    <button
                      type="button"
                      onClick={() => togglePunchSort('punchTime')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      کات
                      <SortIcon active={punchSort.key === 'punchTime'} dir={punchSort.dir} />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium">
                    <button
                      type="button"
                      onClick={() => togglePunchSort('device')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      ئامێر
                      <SortIcon active={punchSort.key === 'device'} dir={punchSort.dir} />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium">شێوازی ناسینەوە</th>
                  <th className="py-3 px-4 font-medium">
                    <button
                      type="button"
                      onClick={() => togglePunchSort('status')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      بارودۆخ
                      <SortIcon active={punchSort.key === 'status'} dir={punchSort.dir} />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {pagedPunches.map((p) => {
                  const fullName = p.employee
                    ? `${p.employee.firstName} ${p.employee.lastName}`
                    : 'نەبەستراوەتەوە';
                  const dept = p.employee?.department?.name;
                  const dt = fmtBaghdadParts(p.punchTime);
                  const status = getPunchStatusMeta(p);
                  const isFlashing = flashPunchIds.has(p.id);

                  return (
                    <tr
                      key={p.id}
                      className={`transition-colors duration-700 ${
                        isFlashing
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/35 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <EmployeeAvatar
                            bioPhotoBase64={p.bioPhotoBase64}
                            avatar={p.employee?.avatar}
                            name={p.employee ? fullName : p.enrollId}
                            muted={!p.employee}
                          />
                          <div className="min-w-0 leading-snug">
                            <div
                              className={`text-sm font-medium truncate ${
                                p.employee
                                  ? 'text-slate-900 dark:text-slate-100'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {fullName}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                              {dept && <span className="truncate">{dept}</span>}
                              {dept && <span className="text-slate-300 dark:text-slate-600">·</span>}
                              <span className="font-mono tabular-nums" dir="ltr">
                                #{p.enrollId}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="leading-snug tabular-nums" dir="ltr">
                          <div className="text-sm font-medium text-slate-800 dark:text-slate-200 text-right">
                            {dt.time || '—'}
                          </div>
                          <div className="text-xs text-slate-400 text-right mt-0.5">{dt.date}</div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {renderDeviceCell(p.deviceSn, p.deviceName)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="text-sm text-slate-700 dark:text-slate-300">
                          {formatVerifyMode(p.verifyMode)}
                        </div>
                        {p.inOutState != null && (
                          <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                            State {p.inOutState}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <DotBadge tone={status.tone} label={status.label} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 whitespace-nowrap">
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleAllBios}
                      aria-label="دیاریکردنی هەمووان"
                      className="h-4 w-4 rounded border-slate-300 accent-slate-900 dark:accent-slate-100 cursor-pointer align-middle"
                    />
                  </th>
                  <th className="py-3 px-4 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleBioSort('employee')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      کارمەند
                      <SortIcon active={bioSort.key === 'employee'} dir={bioSort.dir} />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium">کارت</th>
                  <th className="py-3 px-4 font-medium">پەنجەمۆر (FP)</th>
                  <th className="py-3 px-4 font-medium">ڕوخسار (Face)</th>
                  <th className="py-3 px-4 font-medium">دەست (Palm)</th>
                  <th className="py-3 px-4 font-medium">VL Face</th>
                  <th className="py-3 px-4 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleBioSort('device')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      ئامێری تۆمارکردن
                      <SortIcon active={bioSort.key === 'device'} dir={bioSort.dir} />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleBioSort('privilege')}
                      className="inline-flex items-center gap-1.5 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      ئاست
                      <SortIcon active={bioSort.key === 'privilege'} dir={bioSort.dir} />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium text-center">تۆمارکردن</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {pagedBios.map((b) => {
                  const fullName = b.employee
                    ? `${b.employee.firstName} ${b.employee.lastName}`
                    : b.name || '—';
                  const dept = b.employee?.department?.name;
                  const checked = selectedEnrollIds.includes(b.enrollId);

                  return (
                    <tr
                      key={b.id}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                        checked ? 'bg-slate-50/80 dark:bg-slate-800/30' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 w-10">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEnrollId(b.enrollId)}
                          aria-label={`دیاریکردنی ${fullName}`}
                          className="h-4 w-4 rounded border-slate-300 accent-slate-900 dark:accent-slate-100 cursor-pointer align-middle"
                        />
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <EmployeeAvatar
                            bioPhotoBase64={b.bioPhotoBase64}
                            avatar={b.employee?.avatar}
                            name={fullName}
                          />
                          <div className="min-w-0 leading-snug">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {fullName}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                              {dept && <span className="truncate">{dept}</span>}
                              {dept && <span className="text-slate-300 dark:text-slate-600">·</span>}
                              <span className="font-mono tabular-nums" dir="ltr">
                                #{b.enrollId}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-sm font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {b.cardNo || <span className="text-slate-300 dark:text-slate-600">—</span>}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {b.hasFingerprint ? (
                          <DotBadge
                            tone="emerald"
                            label={`${b.fingerprintCount}${b.fpVersion ? ` · v${b.fpVersion}` : ''}`}
                          />
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600 text-xs">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {b.hasFace || b.hasVlFace || b.hasBioPhoto || Boolean(b.bioPhotoBase64) ? (
                          <DotBadge
                            tone="blue"
                            label={
                              b.faceVersion
                                ? `v${b.faceVersion.replace(/^v/i, '')}`
                                : b.faceMajorVer
                                  ? `v${b.faceMajorVer}`
                                  : 'هەیە'
                            }
                          />
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600 text-xs">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {b.hasPalm ? (
                          <DotBadge tone="violet" label={`${b.palmCount || 1}`} />
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600 text-xs">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {b.hasVlFace || b.hasBioPhoto || Boolean(b.bioPhotoBase64) ? (
                          <DotBadge
                            tone="cyan"
                            label={
                              b.vlFaceVersion
                                ? `v${b.vlFaceVersion.replace(/^v/i, '')}`
                                : 'هەیە'
                            }
                          />
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600 text-xs">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {renderDeviceCell(b.sourceDeviceSn, b.deviceName)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {b.privilege === 14 ? (
                          <DotBadge tone="amber" label="Admin" />
                        ) : (
                          <DotBadge tone="slate" label="کارمەند" />
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-center">
                        {b.employee?.id ? (
                          <button
                            type="button"
                            onClick={() =>
                              setEnrollTarget({
                                id: b.employee!.id,
                                name: fullName,
                                enrollId: b.enrollId,
                              })
                            }
                            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Fingerprint className="w-3.5 h-3.5 text-slate-500" />
                            تۆمارکردن
                          </button>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600 text-xs">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer (Numbered pagination with ellipsis & range indicator) */}
        <div className="rounded-b-2xl border-t border-slate-100 dark:border-slate-800 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white dark:bg-[#1a1d24]">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span>پیشاندان:</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                aria-label="ژمارەی دێڕ لە پەڕەیەکدا"
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              >
                {PAGE_SIZE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 hidden sm:inline-block" />

            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <span>
                {totalItems > 0 ? (
                  <>
                    پیشاندانی{' '}
                    <span className="font-medium text-slate-700 dark:text-slate-200" dir="ltr">
                      {rangeStart}–{rangeEnd}
                    </span>{' '}
                    لە{' '}
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {totalItems}
                    </span>
                  </>
                ) : (
                  '0 تۆمار'
                )}
              </span>
              {totalItems > 0 && (
                <>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span>
                    پەڕەی{' '}
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {safePage}
                    </span>{' '}
                    لە{' '}
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {totalPages}
                    </span>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              پێشوو
            </button>

            <div className="flex items-center gap-1">
              {pageNumbers.map((item, idx) =>
                item === 'ellipsis' ? (
                  <span
                    key={`ellipsis-${idx}`}
                    className="h-8 min-w-[28px] px-1 inline-flex items-center justify-center text-xs text-slate-400 dark:text-slate-500 select-none"
                    aria-hidden="true"
                  >
                    ...
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setPage(item)}
                    aria-current={safePage === item ? 'page' : undefined}
                    aria-label={`پەڕەی ${item}`}
                    className={`h-8 min-w-[32px] px-2 rounded-lg border text-xs font-medium tabular-nums inline-flex items-center justify-center transition-colors cursor-pointer ${
                      safePage === item
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item}
                  </button>
                ),
              )}
            </div>

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              دواتر
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Sync Modal (Clean Tailwind) */}
      {syncModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          onClick={() => !syncMutation.isPending && setSyncModalOpen(false)}
          dir="rtl"
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                هاوکاتکردن بۆ ئامێرەکان
              </h2>
              <button
                type="button"
                onClick={() => !syncMutation.isPending && setSyncModalOpen(false)}
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="داخستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedEnrollIds.length > 0
                  ? `${selectedEnrollIds.length} کارمەندی دیاریکراو دەنێردرێن بۆ ئەم ئامێرانە:`
                  : 'هەموو کارمەندە چالاکەکان (خاوەن Enroll ID) دەنێردرێن بۆ ئەم ئامێرانە:'}
              </p>

              <div className="space-y-1 max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 p-2 bg-slate-50/40 dark:bg-slate-900/40">
                {devices.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">
                    هیچ ئامێرێک تۆمار نەکراوە
                  </p>
                ) : (
                  devices.map((d) => {
                    const checked = targetDeviceSns.includes(d.serialNumber);
                    return (
                      <label
                        key={d.id}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-white dark:hover:bg-slate-800 cursor-pointer transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTargetDevice(d.serialNumber)}
                          className="h-4 w-4 rounded border-slate-300 accent-slate-900 dark:accent-slate-100"
                        />
                        <div className="min-w-0 leading-snug">
                          <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                            {d.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400" dir="ltr">
                            {d.serialNumber}
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeBiometrics}
                  onChange={(e) => setIncludeBiometrics(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-slate-900 dark:accent-slate-100"
                />
                هاوکاتکردنی پەنجەمۆر، ڕوخسار و وێنە (Biometrics)
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSyncModalOpen(false)}
                disabled={syncMutation.isPending}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                پاشگەزبوونەوە
              </button>
              <button
                type="button"
                disabled={syncMutation.isPending || targetDeviceSns.length === 0}
                onClick={() => syncMutation.mutate()}
                className="h-9 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {syncMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                ناردن بۆ ئامێرەکان
              </button>
            </div>
          </div>
        </div>
      )}
      <BiometricEnrollModal
        open={Boolean(enrollTarget)}
        onClose={() => setEnrollTarget(null)}
        employee={enrollTarget}
      />
    </div>
  );
}
