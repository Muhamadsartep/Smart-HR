import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Fingerprint,
  Usb,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  CreditCard,
  Settings,
} from 'lucide-react';
import { biometricApi } from '../services/api';
import { toast } from '../lib/toast';
import HandFingerPicker from './HandFingerPicker';

const BRIDGE_STORAGE_KEY = 'zk_usb_bridge_url';
const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:24008';

type BridgeStatus = 'unknown' | 'checking' | 'connected' | 'disconnected';

function UsbStatusToolbar({
  status,
  info,
  bridgeUrl,
  onBridgeUrlChange,
  showSettings,
  onToggleSettings,
  onCheck,
  disabled,
}: {
  status: BridgeStatus;
  info?: string;
  bridgeUrl: string;
  onBridgeUrlChange: (val: string) => void;
  showSettings: boolean;
  onToggleSettings: () => void;
  onCheck: () => void;
  disabled?: boolean;
}) {
  const pillStyle: Record<BridgeStatus, { wrap: string; dot: string; label: string }> = {
    connected: {
      wrap: 'bg-emerald-50/90 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/70',
      dot: 'bg-emerald-500',
      label: 'USB ئامادەیە',
    },
    disconnected: {
      wrap: 'bg-rose-50/90 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/70',
      dot: 'bg-rose-500',
      label: 'پەیوەندی نییە',
    },
    checking: {
      wrap: 'bg-slate-50 text-slate-600 border-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      dot: 'bg-amber-500',
      label: 'پشکنین...',
    },
    unknown: {
      wrap: 'bg-slate-50 text-slate-600 border-slate-200/80 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700',
      dot: 'bg-slate-400',
      label: 'پەیوەندی نییە',
    },
  };
  const s = pillStyle[status];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-[11px] font-medium whitespace-nowrap ${s.wrap}`}
          >
            {status === 'checking' ? (
              <Loader2 className="w-3 h-3 animate-spin text-slate-500" />
            ) : (
              <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${s.dot}`} />
            )}
            <span>{s.label}</span>
          </span>
          {info && status === 'connected' && (
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate max-w-[180px]">
              {info}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onCheck}
            disabled={status === 'checking' || disabled}
            title="پشکنینی پەیوەندی USB"
            aria-label="پشکنینی پەیوەندی USB"
            className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${status === 'checking' ? 'animate-spin' : ''}`} />
            <span>پشکنین</span>
          </button>
          <button
            type="button"
            onClick={onToggleSettings}
            aria-expanded={showSettings}
            title="ڕێکخستنی ناونیشانی Local Bridge"
            aria-label="ڕێکخستنی ناونیشانی Local Bridge"
            className={`h-7 w-7 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
              showSettings
                ? 'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-800'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {showSettings && (
        <div className="rounded-lg border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5">
          <label className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
            ناونیشانی Local Bridge (ISSOnline)
          </label>
          <input
            type="text"
            dir="ltr"
            value={bridgeUrl}
            onChange={(e) => onBridgeUrlChange(e.target.value)}
            placeholder={DEFAULT_BRIDGE_URL}
            className={`${INPUT_CLS} font-mono`}
          />
        </div>
      )}
    </div>
  );
}

function UsbCaptureProgressCard({
  onCancel,
  compact = false,
}: {
  onCancel: () => void;
  compact?: boolean;
}) {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % 3);
    }, 2000);
    return () => window.clearInterval(id);
  }, []);

  const steps = ['١', '٢', '٣'];

  return (
    <div
      className={`rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/75 dark:bg-indigo-950/35 ${
        compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative h-8 w-8 rounded-lg bg-indigo-100 dark:bg-indigo-900/60 flex items-center justify-center flex-shrink-0">
            <span className="animate-ping absolute inset-0 rounded-lg bg-indigo-400/25" />
            <Fingerprint className="relative w-4 h-4 text-indigo-600 dark:text-indigo-300 animate-pulse" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-800 dark:text-indigo-200">
              <span className="tabular-nums">١ • ٢ • ٣</span>
              <span className="text-indigo-300 dark:text-indigo-700">—</span>
              <span className="truncate">تکایە ٣ جار پەنجە بخەرە سەر ئامێرەکە...</span>
            </div>
            <p className="text-[10.5px] text-indigo-600/80 dark:text-indigo-300/80 mt-0.5">
              چاوەڕێی تەواوبوونی سکان لە ZK8500R دەکرێت
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="h-7 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer flex-shrink-0"
        >
          هەڵوەشاندنەوە
        </button>
      </div>

      <div className="flex items-center justify-center gap-1.5" dir="rtl">
        {steps.map((num, idx) => {
          const isCurrent = idx === activeStep;
          const isDone = idx < activeStep;
          return (
            <React.Fragment key={num}>
              <span
                className={`h-6 w-6 rounded-full text-[11px] font-semibold inline-flex items-center justify-center border transition-all duration-300 ${
                  isCurrent
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm ring-4 ring-indigo-500/20 scale-105'
                    : isDone
                      ? 'bg-indigo-100 border-indigo-300 text-indigo-700 dark:bg-indigo-900/60 dark:border-indigo-700 dark:text-indigo-300'
                      : 'bg-white border-indigo-200/80 text-indigo-400 dark:bg-slate-900 dark:border-indigo-800 dark:text-indigo-500'
                }`}
              >
                {num}
              </span>
              {idx < 2 && (
                <span
                  className={`h-0.5 w-8 rounded-full transition-colors duration-300 ${
                    isDone ? 'bg-indigo-400' : 'bg-indigo-200/80 dark:bg-indigo-800/80'
                  }`}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

export interface BiometricEnrollModalProps {
  open: boolean;
  onClose: () => void;
  entityType?: 'employee' | 'student';
  enrolledFingers?: number[];
  employee: {
    id: string;
    name: string;
    enrollId?: string | null;
  } | null;
}

export interface InlineUsbCaptureValue {
  usbTemplateBase64: string;
  fingerIndex: number;
  cardNo: string;
  fpVersion: string;
  autoSyncBiometrics: boolean;
}

export function InlineUsbEnrollBox({
  value,
  onChange,
  enrollHint,
  enrolledFingers,
}: {
  value: InlineUsbCaptureValue;
  onChange: (next: InlineUsbCaptureValue) => void;
  enrollHint?: string;
  enrolledFingers?: number[];
}) {
  const [bridgeUrl, setBridgeUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(BRIDGE_STORAGE_KEY) || DEFAULT_BRIDGE_URL;
    } catch {
      return DEFAULT_BRIDGE_URL;
    }
  });
  const [showBridgeSettings, setShowBridgeSettings] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>('unknown');
  const [capturing, setCapturing] = useState(false);
  const [bridgeErr, setBridgeErr] = useState('');
  const cancelledRef = useRef(false);
  const activeBaseRef = useRef('');

  const normBase = (raw: string) => raw.trim().replace(/\/+$/, '');
  const sendCancel = (base: string) => {
    if (!base) return;
    fetch(`${base}/ISSOnline/cancelCapture`, { method: 'GET' }).catch(() => {});
  };

  useEffect(() => {
    return () => {
      if (activeBaseRef.current) {
        cancelledRef.current = true;
        sendCancel(activeBaseRef.current);
        activeBaseRef.current = '';
      }
    };
  }, []);

  const formatErr = (base: string, err: unknown) => {
    const isMixed =
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      base.toLowerCase().startsWith('http://');
    if (err instanceof TypeError) {
      return isMixed
        ? 'بلۆکی Mixed Content (HTTP لەناو HTTPS). تکایە HTTPS بەکاربهێنە یان ڕێگە بە Insecure content بدە.'
        : 'پەیوەندی بە ISSOnline.exe شکستی هێنا (CORS یان ناچالاکە لەسەر پۆرتی 24008).';
    }
    return err instanceof Error && err.message ? err.message : 'هەڵە لە پەیوەندی بە USB';
  };

  const handleCheck = async () => {
    const base = normBase(bridgeUrl);
    if (!base) return;
    try { localStorage.setItem(BRIDGE_STORAGE_KEY, base); } catch {}
    setBridgeStatus('checking');
    setBridgeErr('');
    try {
      const res = await fetch(`${base}/ISSOnline/info`, { method: 'GET' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let ok = true;
      try {
        const j = await res.json();
        if (j && typeof j.ret === 'number' && j.ret !== 0) ok = false;
      } catch {}
      setBridgeStatus(ok ? 'connected' : 'disconnected');
      if (ok) toast.success('پەیوەندی بە ZK8500R (ISSOnline) جێگیرە');
      else setBridgeErr('ISSOnline وەڵامی هەڵەی گەڕاندەوە.');
    } catch (err) {
      setBridgeStatus('disconnected');
      setBridgeErr(formatErr(base, err));
    }
  };

  const handleCapture = async () => {
    const base = normBase(bridgeUrl);
    if (!base) return;
    try { localStorage.setItem(BRIDGE_STORAGE_KEY, base); } catch {}
    cancelledRef.current = false;
    activeBaseRef.current = base;
    setCapturing(true);
    setBridgeErr('');

    try {
      const beginRes = await fetch(`${base}/ISSOnline/beginCapture?type=1&FakeFunOn=0`, { method: 'GET' });
      if (!beginRes.ok) throw new Error(`HTTP ${beginRes.status}`);
      try {
        const bj = await beginRes.json();
        if (bj && typeof bj.ret === 'number' && bj.ret !== 0) {
          throw new Error(`ئامێرەکە ئامادە نییە (ret=${bj.ret})`);
        }
      } catch (e: any) {
        if (e?.message?.includes('ret=')) throw e;
      }

      setBridgeStatus('connected');
      const deadline = Date.now() + 30_000;
      while (!cancelledRef.current && Date.now() < deadline) {
        await new Promise((r) => window.setTimeout(r, 800));
        if (cancelledRef.current) return;
        const pollRes = await fetch(`${base}/ISSOnline/getTemplate`, { method: 'GET' });
        if (!pollRes.ok) continue;
        let json: any = null;
        try { json = await pollRes.json(); } catch { continue; }
        const tpl = String(
          json?.data?.template ||
            json?.template ||
            json?.data?.templateBase64 ||
            json?.templateBase64 ||
            json?.data?.tmp ||
            json?.tmp ||
            '',
        ).trim();
        if (json?.ret === 0 && tpl) {
          const card = String(json?.data?.cardNo || json?.cardNo || value.cardNo || '').trim();
          const ver = String(json?.data?.version || json?.version || json?.data?.fpVersion || '10.0').trim();
          onChange({
            ...value,
            usbTemplateBase64: tpl,
            cardNo: card,
            fpVersion: ver,
          });
          toast.success('پەنجەمۆر بە سەرکەوتوویی وەرگیرا');
          return;
        }
      }
      if (!cancelledRef.current) {
        sendCancel(base);
        setBridgeErr('کاتی تۆمارکردن تەواوبوو (٣٠ چرکە).');
      }
    } catch (err) {
      if (!cancelledRef.current) {
        sendCancel(base);
        setBridgeStatus('disconnected');
        setBridgeErr(formatErr(base, err));
      }
    } finally {
      activeBaseRef.current = '';
      setCapturing(false);
    }
  };

  const handleCancel = () => {
    cancelledRef.current = true;
    const base = activeBaseRef.current || normBase(bridgeUrl);
    activeBaseRef.current = '';
    sendCancel(base);
    setCapturing(false);
  };

  return (
    <div
      className="rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-900/40 p-3.5 sm:p-4 space-y-3"
      dir="rtl"
    >
      {/* Clean top bar: title + compact USB status pill + refresh + gear */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-7 w-7 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center flex-shrink-0">
            <Fingerprint className="w-3.5 h-3.5 text-slate-700 dark:text-slate-200" />
          </div>
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
            بەستنەوە بە پەنجەمۆر (USB)
          </span>
        </div>
        <UsbStatusToolbar
          status={bridgeStatus}
          bridgeUrl={bridgeUrl}
          onBridgeUrlChange={(val) => {
            setBridgeUrl(val);
            try {
              localStorage.setItem(BRIDGE_STORAGE_KEY, normBase(val));
            } catch {}
          }}
          showSettings={showBridgeSettings}
          onToggleSettings={() => setShowBridgeSettings((v) => !v)}
          onCheck={handleCheck}
          disabled={capturing}
        />
      </div>

      {enrollHint && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">{enrollHint}</p>
      )}

      {/* Visual Compact 2-Hand Finger Picker */}
      <HandFingerPicker
        value={value.fingerIndex}
        onChange={(fingerIndex) => onChange({ ...value, fingerIndex })}
        enrolledFingers={enrolledFingers}
        compact
        disabled={capturing}
      />

      {/* Optional Card No */}
      <div>
        <label className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
          <CreditCard className="w-3 h-3" />
          ژمارەی کارت (ئارەزوومەندانە)
        </label>
        <input
          type="text"
          dir="ltr"
          value={value.cardNo}
          onChange={(e) => onChange({ ...value, cardNo: e.target.value })}
          placeholder="Card No"
          className={`${INPUT_CLS} font-mono text-right`}
        />
      </div>

      {capturing ? (
        <UsbCaptureProgressCard onCancel={handleCancel} compact />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCapture}
            className="h-9 px-3.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Usb className="w-3.5 h-3.5" />
            وەرگرتن بە USB (ZK8500R)
          </button>
        </div>
      )}

      {bridgeErr && (
        <div className="rounded-lg border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300 flex items-start gap-1.5 leading-relaxed">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
          <span>{bridgeErr}</span>
        </div>
      )}

      {value.usbTemplateBase64 && (
        <div className="rounded-lg border border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/30 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] text-emerald-800 dark:text-emerald-200">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
            پەنجەمۆر وەرگیرا ({value.usbTemplateBase64.length} پیت · v{value.fpVersion || '10.0'}) — لەگەڵ پاشەکەوتکردن دەنێردرێت
          </span>
          <button
            type="button"
            onClick={() => onChange({ ...value, usbTemplateBase64: '' })}
            className="text-emerald-700 dark:text-emerald-300 font-medium hover:underline cursor-pointer flex-shrink-0"
          >
            لابردن
          </button>
        </div>
      )}

      <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer pt-0.5">
        <input
          type="checkbox"
          checked={value.autoSyncBiometrics}
          onChange={(e) => onChange({ ...value, autoSyncBiometrics: e.target.checked })}
          className="h-3.5 w-3.5 rounded border-slate-300 accent-slate-900 dark:accent-slate-100"
        />
        هاوکاتکردنی خۆکار بۆ هەموو ئامێرە چالاکەکان
      </label>
    </div>
  );
}

const INPUT_CLS =
  'w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 focus:border-slate-400 dark:focus:border-slate-500 transition-colors';

export default function BiometricEnrollModal({
  open,
  onClose,
  entityType = 'employee',
  enrolledFingers,
  employee,
}: BiometricEnrollModalProps) {
  const queryClient = useQueryClient();
  const [fingerIndex, setFingerIndex] = useState<number>(6);
  const [enrollIdInput, setEnrollIdInput] = useState<string>('');
  const [loadingNextId, setLoadingNextId] = useState(false);

  // USB ZK8500R Local Bridge
  const [bridgeUrl, setBridgeUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(BRIDGE_STORAGE_KEY) || DEFAULT_BRIDGE_URL;
    } catch {
      return DEFAULT_BRIDGE_URL;
    }
  });
  const [showBridgeSettings, setShowBridgeSettings] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>('unknown');
  const [bridgeInfo, setBridgeInfo] = useState<string>('');
  const [bridgeError, setBridgeError] = useState<string>('');
  const [capturing, setCapturing] = useState(false);
  const [capturedTemplate, setCapturedTemplate] = useState('');
  const [capturedVersion, setCapturedVersion] = useState('10.0');
  const [capturedCardNo, setCapturedCardNo] = useState('');
  const [autoSync, setAutoSync] = useState(true);
  const [showManualFields, setShowManualFields] = useState(false);
  const captureCancelledRef = useRef(false);
  const activeCaptureBaseRef = useRef<string>('');

  const sendCancelCapture = (base: string) => {
    if (!base) return;
    fetch(`${base}/ISSOnline/cancelCapture`, { method: 'GET' }).catch(() => {});
  };

  useEffect(() => {
    if (!open) {
      if (activeCaptureBaseRef.current) {
        captureCancelledRef.current = true;
        sendCancelCapture(activeCaptureBaseRef.current);
        activeCaptureBaseRef.current = '';
      }
      setCapturing(false);
      return;
    }
    setCapturedTemplate('');
    setCapturedCardNo('');
    setBridgeStatus('unknown');
    setBridgeInfo('');
    setBridgeError('');
    setShowBridgeSettings(false);
    setShowManualFields(false);

    const existingPin = employee?.enrollId?.trim() || '';
    if (existingPin) {
      setEnrollIdInput(existingPin);
      setLoadingNextId(false);
    } else if (employee?.id) {
      setEnrollIdInput('');
      setLoadingNextId(true);
      biometricApi
        .getNextEnrollId(entityType)
        .then((res) => {
          if (res?.nextEnrollId) {
            setEnrollIdInput((prev) => prev || res.nextEnrollId);
          }
        })
        .catch(() => {})
        .finally(() => setLoadingNextId(false));
    }
  }, [open, employee?.id, employee?.enrollId, entityType]);

  // Ensure capture is cancelled if component unmounts mid-capture
  useEffect(() => {
    return () => {
      if (activeCaptureBaseRef.current) {
        captureCancelledRef.current = true;
        sendCancelCapture(activeCaptureBaseRef.current);
        activeCaptureBaseRef.current = '';
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const enrollUsbMutation = useMutation({
    mutationFn: () =>
      biometricApi.enrollUsb({
        ...(entityType === 'student' ? { studentId: employee!.id } : { employeeId: employee!.id }),
        ...(enrollIdInput.trim() ? { biometricEnrollId: enrollIdInput.trim() } : {}),
        templateBase64: capturedTemplate.trim() || undefined,
        fingerIndex,
        version: capturedVersion.trim() || '10.0',
        cardNo: capturedCardNo.trim() || undefined,
        autoSync,
      }),
    onSuccess: (res) => {
      toast.success(
        res.queuedCount > 0
          ? `خەزنکرا و نێردرا بۆ ${res.deviceCount} ئامێر (${res.queuedCount} فەرمان)`
          : 'تێمپڵەیتەکە بە سەرکەوتوویی خەزنکرا',
      );
      queryClient.invalidateQueries({ queryKey: ['biometric-employees'] });
      queryClient.invalidateQueries({ queryKey: ['biometric-commands'] });
      queryClient.invalidateQueries({ queryKey: ['biometric-devices'] });
      queryClient.invalidateQueries({ queryKey: ['students'] });
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.message || 'خەزنکردنی تێمپڵەیت سەرکەوتوو نەبوو');
    },
  });

  const normalizeBridgeUrl = (raw: string) => raw.trim().replace(/\/+$/, '');

  const saveBridgeUrl = (val: string) => {
    setBridgeUrl(val);
    try {
      localStorage.setItem(BRIDGE_STORAGE_KEY, normalizeBridgeUrl(val));
    } catch {}
  };

  const formatBridgeError = (base: string, err: unknown): string => {
    const isMixedContent =
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      base.toLowerCase().startsWith('http://');
    if (err instanceof TypeError) {
      if (isMixedContent) {
        return 'وێبگەڕ داواکاری HTTPـی لەسەر لاپەڕەی HTTPS بلۆک کرد (Mixed Content). تکایە ناونیشانی HTTPS بەکاربهێنە یان ڕێگە بە Insecure content بدە لە ڕێکخستنەکانی وێبگەڕدا.';
      }
      return 'پەیوەندی بە ISSOnline.exe شکستی هێنا (CORS یان سێرڤەرەکە ناچالاکە). دڵنیابە بەرنامەی ISSOnline لەسەر پۆرتی 24008 کاردەکات.';
    }
    return err instanceof Error && err.message
      ? err.message
      : 'پەیوەندی بە ئامێری USB (ISSOnline) سەرکەوتوو نەبوو';
  };

  const checkBridgeConnection = async () => {
    const base = normalizeBridgeUrl(bridgeUrl);
    if (!base) return;
    setBridgeStatus('checking');
    setBridgeError('');
    setBridgeInfo('');
    try {
      const res = await fetch(`${base}/ISSOnline/info`, { method: 'GET' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let infoText = 'ئامێری ISSOnline ئامادەیە';
      let isOk = true;
      try {
        const json = await res.json();
        if (json && typeof json.ret === 'number' && json.ret !== 0) {
          isOk = false;
        }
        const ver = json?.data?.ver || json?.ver || json?.data?.sdkVer;
        const devName = json?.data?.deviceName || json?.data?.device || json?.deviceName;
        if (devName && ver) infoText = `${devName} (v${ver})`;
        else if (devName) infoText = String(devName);
        else if (ver) infoText = `ISSOnline v${ver}`;
      } catch {
        // Non-JSON HTTP 200 is still treated as connected
      }
      if (!isOk) {
        setBridgeStatus('disconnected');
        setBridgeError('ئامێری ISSOnline وەڵامی هەڵەی گەڕاندەوە. دڵنیابە ZK8500R پەیوەستکراوە.');
        return;
      }
      setBridgeStatus('connected');
      setBridgeInfo(infoText);
      toast.success('پەیوەندی بە ئامێری USB (ISSOnline) جێگیرە');
    } catch (err) {
      const msg = formatBridgeError(base, err);
      setBridgeStatus('disconnected');
      setBridgeError(msg);
      toast.error(msg);
    }
  };

  const cancelUsbCapture = () => {
    captureCancelledRef.current = true;
    const base = activeCaptureBaseRef.current || normalizeBridgeUrl(bridgeUrl);
    activeCaptureBaseRef.current = '';
    sendCancelCapture(base);
    setCapturing(false);
  };

  const captureFromUsbBridge = async () => {
    const base = normalizeBridgeUrl(bridgeUrl);
    if (!base) {
      toast.error('تکایە ناونیشانی Local Bridge بنووسە');
      return;
    }

    captureCancelledRef.current = false;
    activeCaptureBaseRef.current = base;
    setBridgeError('');
    setCapturing(true);

    try {
      // Step 1: Begin 3-press registration capture (simple GET, no custom headers)
      const beginRes = await fetch(
        `${base}/ISSOnline/beginCapture?type=1&FakeFunOn=0`,
        { method: 'GET' },
      );
      if (!beginRes.ok) throw new Error(`HTTP ${beginRes.status}`);
      let beginJson: any = null;
      try {
        beginJson = await beginRes.json();
      } catch {}
      if (beginJson && typeof beginJson.ret === 'number' && beginJson.ret !== 0) {
        throw new Error(`ئامێرەکە ئامادە نییە (ret=${beginJson.ret})`);
      }

      setBridgeStatus('connected');

      // Step 2: Poll /ISSOnline/getTemplate every ~800ms for up to 30 seconds
      const POLL_INTERVAL_MS = 800;
      const TIMEOUT_MS = 30_000;
      const deadline = Date.now() + TIMEOUT_MS;

      while (!captureCancelledRef.current && Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
        if (captureCancelledRef.current) return;

        let pollRes: Response;
        try {
          pollRes = await fetch(`${base}/ISSOnline/getTemplate`, { method: 'GET' });
        } catch (pollErr) {
          throw pollErr;
        }
        if (!pollRes.ok) continue;

        let json: any = null;
        try {
          json = await pollRes.json();
        } catch {
          continue;
        }

        const tpl = String(
          json?.data?.template ||
            json?.template ||
            json?.data?.templateBase64 ||
            json?.templateBase64 ||
            json?.data?.tmp ||
            json?.tmp ||
            '',
        ).trim();

        if (json?.ret === 0 && tpl) {
          const card = String(json?.data?.cardNo || json?.cardNo || '').trim();
          const ver = String(json?.data?.version || json?.version || json?.data?.fpVersion || '10.0').trim();
          setCapturedTemplate(tpl);
          if (card) setCapturedCardNo(card);
          setCapturedVersion(ver);
          setBridgeStatus('connected');
          activeCaptureBaseRef.current = '';
          toast.success('پەنجەمۆر بە سەرکەوتوویی وەرگیرا');
          return;
        }
      }

      // Timed out — cancel capture cleanly
      if (!captureCancelledRef.current) {
        sendCancelCapture(base);
        const timeoutMsg = 'کاتی تۆمارکردنی پەنجەمۆر تەواوبوو (٣٠ چرکە). تکایە دووبارە هەوڵبدەرەوە.';
        setBridgeError(timeoutMsg);
        toast.error(timeoutMsg);
      }
    } catch (err) {
      if (!captureCancelledRef.current) {
        sendCancelCapture(base);
        const msg = formatBridgeError(base, err);
        setBridgeStatus('disconnected');
        setBridgeError(msg);
        toast.error(msg);
      }
    } finally {
      activeCaptureBaseRef.current = '';
      setCapturing(false);
    }
  };

  if (!open || !employee) return null;

  const hasExistingEnrollId = Boolean(employee.enrollId && employee.enrollId.trim());

  const refreshNextEnrollId = () => {
    setLoadingNextId(true);
    biometricApi
      .getNextEnrollId(entityType)
      .then((res) => {
        if (res?.nextEnrollId) setEnrollIdInput(res.nextEnrollId);
      })
      .catch(() => {})
      .finally(() => setLoadingNextId(false));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
      onClick={onClose}
      dir="rtl"
    >
      <div
        className="w-full max-w-lg max-h-[92vh] flex flex-col bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center flex-shrink-0">
              <Fingerprint className="w-4 h-4 text-slate-700 dark:text-slate-200" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                تۆمارکردنی پەنجەمۆر (USB)
              </h2>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5 truncate">
                <span className="truncate">{employee.name}</span>
                {(enrollIdInput.trim() || employee.enrollId) ? (
                  <span className="font-mono text-slate-700 dark:text-slate-300" dir="ltr">
                    #{enrollIdInput.trim() || employee.enrollId}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="داخستن"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Auto-suggested editable Enroll ID when not yet assigned */}
        {!hasExistingEnrollId && (
          <div className="mx-5 mt-4 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-200">
                ژمارەی پەنجەمۆر (Enroll ID)
              </label>
              <span className="text-[10px] text-slate-400">
                {entityType === 'student' ? 'پێشنیارکراو: 10001+' : 'پێشنیارکراو: 1..9999'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                dir="ltr"
                value={enrollIdInput}
                onChange={(e) => setEnrollIdInput(e.target.value)}
                placeholder={entityType === 'student' ? '10001' : '1'}
                className={`${INPUT_CLS} font-mono flex-1`}
              />
              <button
                type="button"
                onClick={refreshNextEnrollId}
                disabled={loadingNextId}
                title="پێشنیارکردنی ژمارەی بەردەست"
                className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingNextId ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <p className="text-[10px] text-slate-400">
              خۆکارانە لەگەڵ تۆمارکردنی پەنجەمۆر پاشەکەوت دەکرێت لەسەر پڕۆفایلەکە.
            </p>
          </div>
        )}

        {/* Body — USB (ZK8500R / ISSOnline) only */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Interactive 2-Hand Visual Finger Picker */}
          <HandFingerPicker
            value={fingerIndex}
            onChange={setFingerIndex}
            enrolledFingers={enrolledFingers}
            disabled={capturing}
          />

          <div className="space-y-3.5">
              {/* Compact USB Connection Status Pill + Hidden Bridge Settings */}
              <div className="space-y-2">
                <UsbStatusToolbar
                  status={bridgeStatus}
                  info={bridgeInfo}
                  bridgeUrl={bridgeUrl}
                  onBridgeUrlChange={saveBridgeUrl}
                  showSettings={showBridgeSettings}
                  onToggleSettings={() => setShowBridgeSettings((v) => !v)}
                  onCheck={checkBridgeConnection}
                  disabled={capturing}
                />
                {bridgeError && (
                  <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300 flex items-start gap-2 leading-relaxed">
                    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                    <span>{bridgeError}</span>
                  </div>
                )}
              </div>

              {/* Capture Button / Visual 3-Step Press Indicator */}
              {capturing ? (
                <UsbCaptureProgressCard onCancel={cancelUsbCapture} />
              ) : (
                <button
                  type="button"
                  onClick={captureFromUsbBridge}
                  className="w-full h-10 rounded-xl border border-indigo-200/90 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/35 text-indigo-700 dark:text-indigo-200 text-xs font-semibold hover:bg-indigo-100/80 dark:hover:bg-indigo-900/50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Fingerprint className="w-4 h-4" />
                  وەرگرتنی پەنجەمۆر
                </button>
              )}

              {/* Captured status */}
              {(capturedTemplate || capturedCardNo) && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-200">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                    <span>
                      {capturedTemplate
                        ? `تێمپڵەیت وەرگیرا (${capturedTemplate.length} پیت · v${capturedVersion})`
                        : ''}
                      {capturedTemplate && capturedCardNo ? ' · ' : ''}
                      {capturedCardNo ? `کارت: ${capturedCardNo}` : ''}
                    </span>
                  </div>
                </div>
              )}

              {/* Subtle manual fallback toggle */}
              <button
                type="button"
                onClick={() => setShowManualFields((v) => !v)}
                className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 underline cursor-pointer"
              >
                {showManualFields ? 'شاردنەوەی خانەی دەستی' : 'دانانی تێمپڵەیت / کارت بە دەستی'}
              </button>

              {showManualFields && (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      Template Base64
                    </label>
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={capturedTemplate}
                      onChange={(e) => setCapturedTemplate(e.target.value)}
                      className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono text-slate-800 dark:text-slate-100 focus:outline-none"
                      placeholder="Base64 fingerprint template..."
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="flex items-center gap-1 text-[11px] text-slate-500 mb-1">
                        <CreditCard className="w-3 h-3" />
                        ژمارەی کارت (Card No)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={capturedCardNo}
                        onChange={(e) => setCapturedCardNo(e.target.value)}
                        className={`${INPUT_CLS} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        وەشان (Version)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={capturedVersion}
                        onChange={(e) => setCapturedVersion(e.target.value)}
                        className={`${INPUT_CLS} font-mono`}
                      />
                    </div>
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSync}
                  onChange={(e) => setAutoSync(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-slate-900 dark:accent-slate-100"
                />
                هاوکاتکردنی خۆکار بۆ هەموو ئامێرە چالاکەکان
              </label>

              <button
                type="button"
                disabled={
                  (!capturedTemplate.trim() && !capturedCardNo.trim()) ||
                  enrollUsbMutation.isPending
                }
                onClick={() => enrollUsbMutation.mutate()}
                className="w-full h-10 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {enrollUsbMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                خەزنکردن و هاوکاتکردن
              </button>
          </div>
        </div>
      </div>
    </div>
  );
}
