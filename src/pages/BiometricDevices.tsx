import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Fingerprint,
  RefreshCw,
  Edit2,
  Clock,
  Users,
  Terminal,
  RotateCcw,
  Trash2,
  UserMinus,
  ScanFace,
  Image as ImageIcon,
  ShieldAlert,
  Plus,
  Database,
  Upload,
  Eraser,
  User,
  Search,
  ZoomIn,
  X,
  Columns2,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  SlidersHorizontal,
  Loader2,
  MoreHorizontal,
  AlertTriangle,
  Info,
} from 'lucide-react';
import {
  biometricApi,
  BiometricDeviceRow,
  DeviceCommandRow,
  BioPhotoComparisonRow,
} from '../services/api';
import { toast } from '../lib/toast';

const ONLINE_THRESHOLD_MS = 5 * 60 * 1000;

function isDeviceOnline(lastSeenAt: string | null): boolean {
  if (!lastSeenAt) return false;
  const ts = new Date(lastSeenAt).getTime();
  return Number.isFinite(ts) && Date.now() - ts <= ONLINE_THRESHOLD_MS;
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

function fmtBaghdadDateTime(iso: string | null | undefined): string {
  const { date, time } = fmtBaghdadParts(iso);
  return time ? `${date} ${time}` : date;
}

function DotBadge({
  tone,
  label,
}: {
  tone: 'emerald' | 'amber' | 'rose' | 'slate' | 'blue' | 'violet';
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

function CommandStatusBadge({ status }: { status: DeviceCommandRow['status'] }) {
  if (status === 'ACK_OK') return <DotBadge tone="emerald" label="ACK_OK" />;
  if (status === 'ACK_ERROR') return <DotBadge tone="rose" label="ACK_ERROR" />;
  if (status === 'SENT') return <DotBadge tone="blue" label="SENT" />;
  return <DotBadge tone="amber" label="PENDING" />;
}

const PHOTO_PAGE_SIZE_OPTIONS = [20, 40, 80] as const;

const CONTROL_CLS =
  'h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 focus:border-slate-400 dark:focus:border-slate-500 transition-colors';

const INPUT_CLS =
  'w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 focus:border-slate-400 dark:focus:border-slate-500 transition-colors';

type ActiveTab = 'devices' | 'photos';

type ConfirmAction =
  | null
  | {
      type:
        | 'REBOOT'
        | 'CLEAR_LOG'
        | 'CLEAR_DATA'
        | 'SYNC_TIME'
        | 'SYNC_USERS'
        | 'DELETE_USER'
        | 'DATA_QUERY'
        | 'UPLOAD_TRANSACTION'
        | 'CLEAR_PENDING'
        | 'DELETE_DEVICE';
      device?: BiometricDeviceRow;
    };

export default function BiometricDevices() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('devices');
  const [selectedSns, setSelectedSns] = useState<string[]>([]);

  // Contextual Actions Dropdown
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);

  // Command Queue Slide-over Drawer (hidden by default)
  const [commandsDrawerOpen, setCommandsDrawerOpen] = useState(false);
  const [cmdDeviceFilter, setCmdDeviceFilter] = useState('');
  const [cmdStatusFilter, setCmdStatusFilter] = useState('');

  // Employee Photos filters, pagination & Lightbox
  const [bioFiltersOpen, setBioFiltersOpen] = useState(false);
  const [bioSearch, setBioSearch] = useState('');
  const [bioDeptFilter, setBioDeptFilter] = useState('');
  const [bioDeviceFilter, setBioDeviceFilter] = useState('');
  const [bioStatusFilter, setBioStatusFilter] = useState<'ALL' | 'BOTH' | 'DEVICE_ONLY' | 'PROFILE_ONLY'>('ALL');
  const [bioPage, setBioPage] = useState(1);
  const [bioPageSize, setBioPageSize] = useState<number>(20);
  const [lightboxState, setLightboxState] = useState<{
    item: BioPhotoComparisonRow;
    mode: 'PROFILE' | 'BIO' | 'COMPARE';
  } | null>(null);

  // Add / Edit Device Modals
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    serialNumber: '',
    name: '',
    area: '',
    ipAddress: '',
    timezone: '3',
    isEnrollmentStation: false,
    autoSyncBiometrics: true,
  });
  const [editingDevice, setEditingDevice] = useState<BiometricDeviceRow | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    area: '',
    ipAddress: '',
    timezone: '3',
    isActive: true,
    isEnrollmentStation: false,
    autoSyncBiometrics: true,
  });

  // Confirmation modal state
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [includeBiometrics, setIncludeBiometrics] = useState(true);
  const [deleteEnrollId, setDeleteEnrollId] = useState('');
  const [clearDataChecked, setClearDataChecked] = useState(false);
  const [clearDataPhrase, setClearDataPhrase] = useState('');

  // Queries
  const devicesQuery = useQuery({
    queryKey: ['biometric-devices'],
    queryFn: () => biometricApi.getDevices(),
    refetchInterval: 15_000,
  });

  const commandsQuery = useQuery({
    queryKey: ['biometric-commands', { deviceSn: cmdDeviceFilter, status: cmdStatusFilter }],
    queryFn: () =>
      biometricApi.getCommands({
        deviceSn: cmdDeviceFilter || undefined,
        status: cmdStatusFilter || undefined,
      }),
    refetchInterval: commandsDrawerOpen ? 8_000 : false,
    enabled: commandsDrawerOpen,
  });

  const bioPhotosQuery = useQuery({
    queryKey: ['biometric-bio-photos'],
    queryFn: () => biometricApi.getBioPhotos(),
    enabled: activeTab === 'photos',
  });

  const devices = devicesQuery.data || [];
  const commands = commandsQuery.data || [];
  const bioPhotos = bioPhotosQuery.data || [];

  const totalPendingCmds = useMemo(
    () => devices.reduce((sum, d) => sum + (d.pendingCmdQty ?? 0), 0),
    [devices],
  );

  const deviceNameBySn = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of devices) m.set(d.serialNumber, d.name);
    return m;
  }, [devices]);

  // Close Actions dropdown on outside click or Escape
  useEffect(() => {
    if (!actionsMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionsMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [actionsMenuOpen]);

  // Close dropdown if selection clears
  useEffect(() => {
    if (selectedSns.length === 0) setActionsMenuOpen(false);
  }, [selectedSns.length]);

  // Escape key closes active overlay (priority: confirm > lightbox > add/edit > drawer)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmAction) {
        setConfirmAction(null);
        setClearDataChecked(false);
        setClearDataPhrase('');
      } else if (lightboxState) {
        setLightboxState(null);
      } else if (addOpen) {
        setAddOpen(false);
      } else if (editingDevice) {
        setEditingDevice(null);
      } else if (commandsDrawerOpen) {
        setCommandsDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmAction, lightboxState, addOpen, editingDevice, commandsDrawerOpen]);

  const invalidateDevicesAndCommands = () => {
    queryClient.invalidateQueries({ queryKey: ['biometric-devices'] });
    queryClient.invalidateQueries({ queryKey: ['biometric-commands'] });
  };

  // Mutations
  const createDeviceMutation = useMutation({
    mutationFn: () =>
      biometricApi.createDevice({
        serialNumber: addForm.serialNumber.trim(),
        name: addForm.name.trim(),
        area: addForm.area.trim() || null,
        ipAddress: addForm.ipAddress.trim() || null,
        timezone: Number(addForm.timezone) || 3,
        isEnrollmentStation: addForm.isEnrollmentStation,
        autoSyncBiometrics: addForm.autoSyncBiometrics,
      }),
    onSuccess: () => {
      toast.success('ئامێرەکە زیادکرا');
      setAddOpen(false);
      setAddForm({
        serialNumber: '',
        name: '',
        area: '',
        ipAddress: '',
        timezone: '3',
        isEnrollmentStation: false,
        autoSyncBiometrics: true,
      });
      queryClient.invalidateQueries({ queryKey: ['biometric-devices'] });
    },
    onError: (err: any) => toast.error(err?.message || 'زیادکردنی ئامێر سەرکەوتوو نەبوو'),
  });

  const updateDeviceMutation = useMutation({
    mutationFn: (vars: { id: string; data: any }) =>
      biometricApi.updateDevice(vars.id, vars.data),
    onSuccess: () => {
      toast.success('ئامێرەکە نوێکرایەوە');
      setEditingDevice(null);
      queryClient.invalidateQueries({ queryKey: ['biometric-devices'] });
    },
    onError: (err: any) => toast.error(err?.message || 'نوێکردنەوەی ئامێر سەرکەوتوو نەبوو'),
  });

  const deleteDeviceMutation = useMutation({
    mutationFn: (id: string) => biometricApi.deleteDevice(id),
    onSuccess: (res) => {
      toast.success(`ئامێری ${res.serialNumber} سڕایەوە`);
      setSelectedSns((prev) => prev.filter((sn) => sn !== res.serialNumber));
      setConfirmAction(null);
      invalidateDevicesAndCommands();
    },
    onError: (err: any) => toast.error(err?.message || 'سڕینەوەی ئامێر سەرکەوتوو نەبوو'),
  });

  const clearPendingMutation = useMutation({
    mutationFn: (deviceSns?: string[]) => biometricApi.clearPendingCommands(deviceSns),
    onSuccess: (res) => {
      toast.success(`${res.deletedCount} فەرمانی چاوەڕوان پاککرایەوە`);
      setConfirmAction(null);
      invalidateDevicesAndCommands();
    },
    onError: (err: any) => toast.error(err?.message || 'پاککردنەوەی فەرمانەکان سەرکەوتوو نەبوو'),
  });

  const syncUsersMutation = useMutation({
    mutationFn: (vars: { deviceSns: string[]; enrollIds?: string[]; includeBiometrics: boolean }) =>
      biometricApi.syncUsers(vars),
    onSuccess: (res) => {
      toast.success(
        `${res.queuedCount} فەرمان نێردرایە ڕیز بۆ ${res.userCount} کارمەند لەسەر ${res.deviceCount} ئامێر`,
      );
      setConfirmAction(null);
      invalidateDevicesAndCommands();
    },
    onError: (err: any) => toast.error(err?.message || 'هاوکاتکردن سەرکەوتوو نەبوو'),
  });

  const deleteUserMutation = useMutation({
    mutationFn: (vars: { enrollId: string; deviceSns?: string[] }) =>
      biometricApi.deleteUser(vars),
    onSuccess: (res) => {
      toast.success(`فەرمانی سڕینەوەی ID=${res.enrollId} بۆ ${res.deviceCount} ئامێر نێردرایە ڕیز`);
      setConfirmAction(null);
      setDeleteEnrollId('');
      invalidateDevicesAndCommands();
    },
    onError: (err: any) => toast.error(err?.message || 'سڕینەوەی بەکارهێنەر سەرکەوتوو نەبوو'),
  });

  const commandMutation = useMutation({
    mutationFn: (vars: {
      deviceSns: string[];
      action:
        | 'SYNC_TIME'
        | 'REBOOT'
        | 'CLEAR_LOG'
        | 'CLEAR_DATA'
        | 'INFO'
        | 'DATA_QUERY'
        | 'UPLOAD_TRANSACTION';
      confirmClearData?: boolean;
    }) => biometricApi.sendCommand(vars),
    onSuccess: (res) => {
      toast.success(`فەرمانی ${res.action} بۆ ${res.deviceCount} ئامێر نێردرایە ڕیز`);
      setConfirmAction(null);
      setClearDataChecked(false);
      setClearDataPhrase('');
      invalidateDevicesAndCommands();
    },
    onError: (err: any) => toast.error(err?.message || 'ناردنی فەرمان سەرکەوتوو نەبوو'),
  });

  const bioDepartmentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of bioPhotos) {
      if (item.departmentName && item.departmentName.trim()) {
        set.add(item.departmentName.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [bioPhotos]);

  const filteredBioPhotos = useMemo(() => {
    const q = bioSearch.trim().toLowerCase();
    return bioPhotos.filter((item) => {
      if (bioDeptFilter && (item.departmentName?.trim() || '') !== bioDeptFilter) return false;
      if (bioDeviceFilter && item.serialNumber !== bioDeviceFilter) return false;
      const hasProfile = Boolean(item.userPhotoUrl);
      const hasDevicePic = Boolean(item.bioPhotoDataUrl);
      if (bioStatusFilter === 'BOTH' && !(hasProfile && hasDevicePic)) return false;
      if (bioStatusFilter === 'DEVICE_ONLY' && !(hasDevicePic && !hasProfile)) return false;
      if (bioStatusFilter === 'PROFILE_ONLY' && !(hasProfile && !hasDevicePic)) return false;
      if (q) {
        const hay = `${item.employeeName} ${item.enrollId} ${item.employeeCode || ''} ${item.departmentName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bioPhotos, bioSearch, bioDeptFilter, bioDeviceFilter, bioStatusFilter]);

  const activeBioFilterCount = [
    Boolean(bioSearch.trim()),
    Boolean(bioDeptFilter),
    Boolean(bioDeviceFilter),
    bioStatusFilter !== 'ALL',
  ].filter(Boolean).length;

  const clearBioFilters = () => {
    setBioSearch('');
    setBioDeptFilter('');
    setBioDeviceFilter('');
    setBioStatusFilter('ALL');
  };

  useEffect(() => {
    setBioPage(1);
  }, [bioSearch, bioDeptFilter, bioDeviceFilter, bioStatusFilter, bioPageSize]);

  const bioTotalPages = Math.max(1, Math.ceil(filteredBioPhotos.length / bioPageSize));
  const safeBioPage = Math.min(bioPage, bioTotalPages);
  const pagedBioPhotos = useMemo(() => {
    const start = (safeBioPage - 1) * bioPageSize;
    return filteredBioPhotos.slice(start, start + bioPageSize);
  }, [filteredBioPhotos, safeBioPage, bioPageSize]);

  const allSelected = devices.length > 0 && selectedSns.length === devices.length;
  const someSelected = selectedSns.length > 0 && selectedSns.length < devices.length;

  const toggleAllDevices = () => {
    if (allSelected) setSelectedSns([]);
    else setSelectedSns(devices.map((d) => d.serialNumber));
  };

  const toggleDeviceSn = (sn: string) => {
    setSelectedSns((prev) =>
      prev.includes(sn) ? prev.filter((item) => item !== sn) : [...prev, sn],
    );
  };

  const openActionModal = (type: NonNullable<ConfirmAction>['type']) => {
    setActionsMenuOpen(false);
    if (selectedSns.length === 0) {
      toast.error('سەرەتا لانیکەم یەک ئامێر دیاری بکە');
      return;
    }
    setConfirmAction({ type });
  };

  const openCommandsDrawer = (deviceSn = '') => {
    setCmdDeviceFilter(deviceSn);
    setCommandsDrawerOpen(true);
  };

  const openEditModal = (device: BiometricDeviceRow) => {
    setEditForm({
      name: device.name,
      area: device.area || device.location || '',
      ipAddress: device.lastIp || device.ipAddress || '',
      timezone: String(device.timezone ?? 3),
      isActive: device.isActive,
      isEnrollmentStation: Boolean(device.isEnrollmentStation),
      autoSyncBiometrics: device.autoSyncBiometrics !== false,
    });
    setEditingDevice(device);
  };

  const handleRefresh = () => {
    devicesQuery.refetch();
    if (activeTab === 'photos') bioPhotosQuery.refetch();
    if (commandsDrawerOpen) commandsQuery.refetch();
  };

  const closeConfirmModal = () => {
    setConfirmAction(null);
    setClearDataChecked(false);
    setClearDataPhrase('');
  };

  const handleExecuteConfirm = () => {
    if (!confirmAction) return;
    if (confirmAction.type === 'SYNC_USERS') {
      syncUsersMutation.mutate({
        deviceSns: selectedSns,
        includeBiometrics,
      });
    } else if (confirmAction.type === 'DELETE_USER') {
      deleteUserMutation.mutate({
        enrollId: deleteEnrollId.trim(),
        deviceSns: selectedSns.length > 0 ? selectedSns : undefined,
      });
    } else if (confirmAction.type === 'CLEAR_PENDING') {
      clearPendingMutation.mutate(
        cmdDeviceFilter && commandsDrawerOpen
          ? [cmdDeviceFilter]
          : selectedSns.length > 0
            ? selectedSns
            : undefined,
      );
    } else if (confirmAction.type === 'DELETE_DEVICE' && confirmAction.device) {
      deleteDeviceMutation.mutate(confirmAction.device.id);
    } else if (confirmAction.type === 'CLEAR_DATA') {
      if (!clearDataChecked || clearDataPhrase.trim().toUpperCase() !== 'CLEAR') return;
      commandMutation.mutate({
        deviceSns: selectedSns,
        action: 'CLEAR_DATA',
        confirmClearData: true,
      });
    } else {
      commandMutation.mutate({
        deviceSns: selectedSns,
        action: confirmAction.type as any,
      });
    }
  };

  const isActionPending =
    syncUsersMutation.isPending ||
    deleteUserMutation.isPending ||
    commandMutation.isPending ||
    clearPendingMutation.isPending ||
    deleteDeviceMutation.isPending;

  const isFetching =
    devicesQuery.isFetching ||
    (activeTab === 'photos' && bioPhotosQuery.isFetching) ||
    (commandsDrawerOpen && commandsQuery.isFetching);

  const renderDeviceCell = (sn: string | null | undefined, explicitName?: string | null) => {
    if (!sn) return <span className="text-slate-400">—</span>;
    const label = explicitName || deviceNameBySn.get(sn) || sn;
    return (
      <div className="leading-snug min-w-0">
        <div className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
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
      {/* Main SaaS Card */}
      <div className="bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
        {/* Top Header */}
        <div className="px-5 py-4 rounded-t-2xl border-b border-slate-100 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center flex-shrink-0">
              <Fingerprint className="w-5 h-5 text-slate-700 dark:text-slate-200" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 leading-tight truncate">
              ئامێرەکانی پەنجەمۆر
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
            {/* Pill Segmented Control */}
            <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl inline-flex items-center">
              <button
                type="button"
                onClick={() => setActiveTab('devices')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'devices'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Fingerprint className="w-3.5 h-3.5" />
                ئامێرە تۆمارکراوەکان
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('photos')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'photos'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                وێنەی کارمەندان
              </button>
            </div>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />

            {/* Compact Header Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openCommandsDrawer('')}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Terminal className="w-3.5 h-3.5 text-slate-500" />
                تۆماری فەرمانەکان
                {totalPendingCmds > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-semibold tabular-nums">
                    {totalPendingCmds}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => navigate('/biometric-history')}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                پەنجەمۆر و مێژوو
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="h-9 px-3.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                زیادکردنی ئامێر
              </button>

              <button
                type="button"
                onClick={handleRefresh}
                disabled={isFetching}
                title="نوێکردنەوە"
                aria-label="نوێکردنەوە"
                className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 flex-shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {/* TAB 1: Devices */}
        {activeTab === 'devices' && (
          <>
            {/* Minimal Contextual Toolbar */}
            <div className="px-5 py-2.5 bg-slate-50/40 dark:bg-slate-800/20 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                {/* Contextual Actions Dropdown */}
                <div className="relative" ref={actionsMenuRef}>
                  <button
                    type="button"
                    disabled={selectedSns.length === 0}
                    onClick={() => setActionsMenuOpen((prev) => !prev)}
                    aria-expanded={actionsMenuOpen}
                    aria-haspopup="menu"
                    className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      selectedSns.length > 0
                        ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white cursor-pointer shadow-sm'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 opacity-70 cursor-not-allowed'
                    }`}
                  >
                    <MoreHorizontal className="w-3.5 h-3.5" />
                    کردارەکان
                    {selectedSns.length > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-white/20 dark:bg-slate-900/20 text-[10px] font-semibold tabular-nums">
                        {selectedSns.length}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        actionsMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {actionsMenuOpen && (
                    <div
                      role="menu"
                      className="absolute top-full mt-1.5 start-0 z-40 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-1.5"
                    >
                      {/* Group 1: Sync & Data */}
                      <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                        هاوکاتکردن و داتا
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openActionModal('SYNC_USERS')}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-right cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                        هاوکاتکردن بۆ ئامێر
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openActionModal('DATA_QUERY')}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-right cursor-pointer"
                      >
                        <Database className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                        گەڕانی داتا (ATTLOG)
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openActionModal('UPLOAD_TRANSACTION')}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-right cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                        ناردنی تۆمارەکان
                      </button>

                      <div className="my-1.5 border-t border-slate-100 dark:border-slate-800" />

                      {/* Group 2: Device Control */}
                      <div className="px-2.5 pt-1 pb-1 text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                        کۆنتڕۆڵی ئامێر
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openActionModal('SYNC_TIME')}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-right cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                        هاوکاتکردنی کات
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openActionModal('REBOOT')}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-right cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                        ڕیبووت
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openActionModal('CLEAR_PENDING')}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 text-right cursor-pointer"
                      >
                        <Eraser className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                        پاککردنەوەی فەرمان
                      </button>

                      <div className="my-1.5 border-t border-slate-100 dark:border-slate-800" />

                      {/* Group 3: Sensitive / Destructive Actions */}
                      <div className="px-2.5 pt-1 pb-1 text-[10px] font-semibold text-rose-500">
                        کردارە هەستیارەکان
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openActionModal('DELETE_USER')}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 text-right cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5 flex-shrink-0" />
                        سڕینەوەی کارمەند
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openActionModal('CLEAR_LOG')}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 text-right cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 flex-shrink-0" />
                        سڕینەوەی لۆگ
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openActionModal('CLEAR_DATA')}
                        className="w-full px-2.5 py-2 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center gap-2.5 text-right cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5 flex-shrink-0" />
                        سڕینەوەی هەموو داتا
                      </button>
                    </div>
                  )}
                </div>

                {selectedSns.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setSelectedSns([])}
                    className="h-8 px-2.5 rounded-lg text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    لابردنی دیاریکردن
                  </button>
                ) : (
                  <span className="text-xs text-slate-400 hidden sm:inline">
                    ئامێرێک یان زیاتر دیاری بکە بۆ چالاککردنی کردارەکان
                  </span>
                )}
              </div>

              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {devices.length} ئامێر
              </span>
            </div>

            {/* Devices Table */}
            {devicesQuery.isLoading ? (
              <div className="py-20 flex flex-col items-center justify-center gap-2.5 text-slate-500">
                <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
                <span className="text-xs">خەریکی هێنانی ئامێرەکانە...</span>
              </div>
            ) : devices.length === 0 ? (
              <div className="py-20 px-6 flex flex-col items-center justify-center text-center">
                <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-3">
                  <Fingerprint className="w-6 h-6 text-slate-400" />
                </div>
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  هیچ ئامێرێک تۆمار نەکراوە
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  دەتوانیت ئامێر بە دەستی زیاد بکەیت یان چاوەڕێی پەیوەندی ADMS بکەیت.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-b-2xl">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 whitespace-nowrap">
                      <th className="py-3 px-4 w-10">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          ref={(el) => {
                            if (el) el.indeterminate = someSelected;
                          }}
                          onChange={toggleAllDevices}
                          aria-label="دیاریکردنی هەموو ئامێرەکان"
                          className="h-4 w-4 rounded border-slate-300 accent-slate-900 dark:accent-slate-100 cursor-pointer align-middle"
                        />
                      </th>
                      <th className="py-3 px-4 font-medium">ئامێر</th>
                      <th className="py-3 px-4 font-medium">ناونیشانی IP</th>
                      <th className="py-3 px-4 font-medium">ناوچە</th>
                      <th className="py-3 px-4 font-medium">دۆخ</th>
                      <th className="py-3 px-4 font-medium">دوایین چالاکی</th>
                      <th className="py-3 px-3 font-medium text-center">FP</th>
                      <th className="py-3 px-3 font-medium text-center">Face</th>
                      <th className="py-3 px-3 font-medium text-center">Palm</th>
                      <th className="py-3 px-3 font-medium text-center">تۆمار</th>
                      <th className="py-3 px-3 font-medium text-center">فەرمان</th>
                      <th className="py-3 px-3 font-medium text-center">چالاک</th>
                      <th className="py-3 px-4 font-medium text-center">کردار</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {devices.map((dev) => {
                      const online = isDeviceOnline(dev.lastSeenAt);
                      const checked = selectedSns.includes(dev.serialNumber);
                      const lastSeen = fmtBaghdadParts(dev.lastSeenAt);
                      const pendingCount = dev.pendingCmdQty ?? 0;

                      return (
                        <tr
                          key={dev.id}
                          className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                            checked ? 'bg-slate-50/90 dark:bg-slate-800/35' : ''
                          }`}
                        >
                          <td className="py-3.5 px-4 w-10">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDeviceSn(dev.serialNumber)}
                              aria-label={`دیاریکردنی ${dev.name}`}
                              className="h-4 w-4 rounded border-slate-300 accent-slate-900 dark:accent-slate-100 cursor-pointer align-middle"
                            />
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="leading-snug">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                  {dev.name}
                                </span>
                                {dev.isEnrollmentStation && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                                    HR
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5" dir="ltr">
                                {dev.serialNumber}
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums" dir="ltr">
                            {dev.lastIp || dev.ipAddress || '—'}
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                            {dev.area || dev.location || <span className="text-slate-300 dark:text-slate-600">—</span>}
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <DotBadge
                              tone={online ? 'emerald' : 'slate'}
                              label={online ? 'سەرهێڵ' : 'ئۆفلاین'}
                            />
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {lastSeen.time ? (
                              <div className="leading-snug tabular-nums" dir="ltr">
                                <div className="text-xs font-medium text-slate-700 dark:text-slate-200 text-right">
                                  {lastSeen.time}
                                </div>
                                <div className="text-[11px] text-slate-400 text-right mt-0.5">
                                  {lastSeen.date}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600 text-xs">—</span>
                            )}
                          </td>

                          <td className="py-3.5 px-3 text-center text-xs font-medium font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            {dev.fpQty ?? 0}
                          </td>

                          <td className="py-3.5 px-3 text-center text-xs font-medium font-mono tabular-nums text-blue-700 dark:text-blue-400">
                            {dev.faceQty ?? 0}
                          </td>

                          <td className="py-3.5 px-3 text-center text-xs font-medium font-mono tabular-nums text-violet-700 dark:text-violet-400">
                            {dev.palmQty ?? 0}
                          </td>

                          <td className="py-3.5 px-3 text-center text-xs font-medium font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                            {dev.transactionQty ?? 0}
                          </td>

                          <td className="py-3.5 px-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openCommandsDrawer(dev.serialNumber)}
                              title="بینینی تۆماری فەرمانەکانی ئەم ئامێرە"
                              dir="ltr"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:bg-white dark:hover:bg-slate-900 text-xs font-mono tabular-nums transition-colors cursor-pointer"
                            >
                              <span
                                className={
                                  pendingCount > 0
                                    ? 'font-semibold text-amber-600 dark:text-amber-400'
                                    : 'text-slate-600 dark:text-slate-300'
                                }
                              >
                                {pendingCount}
                              </span>
                              <span className="text-slate-400">/ {dev.totalCmdQty ?? 0}</span>
                            </button>
                          </td>

                          <td className="py-3.5 px-3 text-center">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={dev.isActive}
                              disabled={updateDeviceMutation.isPending}
                              onClick={() =>
                                updateDeviceMutation.mutate({
                                  id: dev.id,
                                  data: { isActive: !dev.isActive },
                                })
                              }
                              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                                dev.isActive
                                  ? 'bg-slate-900 dark:bg-emerald-500'
                                  : 'bg-slate-200 dark:bg-slate-700'
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                                  dev.isActive ? '-translate-x-4' : '-translate-x-1'
                                }`}
                              />
                            </button>
                          </td>

                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(dev)}
                                title="دەستکاریکردن"
                                aria-label="دەستکاریکردن"
                                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmAction({ type: 'DELETE_DEVICE', device: dev })}
                                title="سڕینەوەی ئامێر"
                                aria-label="سڕینەوەی ئامێر"
                                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:text-rose-400 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* TAB 2: Employee Photos (Scalable Compact Grid for 500+ Employees) */}
        {activeTab === 'photos' && (
          <>
            {/* Collapsible Filter Toggle Strip */}
            <div className="px-5 py-2.5 bg-slate-50/40 dark:bg-slate-800/20 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {activeBioFilterCount > 0 && !bioFiltersOpen && (
                    <button
                      type="button"
                      onClick={clearBioFilters}
                      className="h-8 px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      پاککردنەوە
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5 ms-auto">
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {filteredBioPhotos.length} کارمەند
                  </span>
                  <button
                    type="button"
                    onClick={() => setBioFiltersOpen((prev) => !prev)}
                    aria-expanded={bioFiltersOpen}
                    className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      bioFiltersOpen || activeBioFilterCount > 0
                        ? 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    فلتەر
                    {activeBioFilterCount > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[10px] font-semibold tabular-nums">
                        {activeBioFilterCount}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {bioFiltersOpen && (
                <div className="pt-3 mt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[190px] sm:max-w-[240px]">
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
                    value={bioDeptFilter}
                    onChange={(e) => setBioDeptFilter(e.target.value)}
                    className={`${CONTROL_CLS} min-w-[140px]`}
                    aria-label="فلتەری بەشەکان"
                  >
                    <option value="">هەموو بەشەکان</option>
                    {bioDepartmentOptions.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>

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
                    value={bioStatusFilter}
                    onChange={(e) => setBioStatusFilter(e.target.value as any)}
                    className={`${CONTROL_CLS} min-w-[140px]`}
                    aria-label="فلتەری دۆخی وێنە"
                  >
                    <option value="ALL">هەموو دۆخەکان</option>
                    <option value="BOTH">هەردوو وێنە</option>
                    <option value="DEVICE_ONLY">تەنها وێنەی ئامێر</option>
                    <option value="PROFILE_ONLY">تەنها وێنەی پڕۆفایل</option>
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

            <div className="p-4 sm:p-5">
              {bioPhotosQuery.isLoading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
                  <span className="text-xs">خەریکی هێنانی وێنەکانە...</span>
                </div>
              ) : filteredBioPhotos.length === 0 ? (
                <div className="py-16 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/20">
                  <ImageIcon className="w-9 h-9 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    {bioPhotos.length === 0
                      ? 'هێشتا هیچ وێنەیەک لە ئامێرەکانەوە نەنێردراوە'
                      : 'هیچ ئەنجامێک لەگەڵ فلتەرەکاندا یەک ناگرێتەوە'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
                  {pagedBioPhotos.map((item) => {
                    const resolvedDeviceName =
                      item.deviceName ||
                      (item.serialNumber ? deviceNameBySn.get(item.serialNumber) : null) ||
                      item.serialNumber ||
                      '—';
                    const hasProfile = Boolean(item.userPhotoUrl);
                    const hasDevice = Boolean(item.bioPhotoDataUrl);
                    const statusLabel =
                      hasProfile && hasDevice
                        ? 'هەردوو'
                        : hasDevice
                          ? 'ئامێر'
                          : 'پڕۆفایل';
                    const statusDot =
                      hasProfile && hasDevice
                        ? 'bg-emerald-500'
                        : hasDevice
                          ? 'bg-blue-500'
                          : 'bg-slate-400';

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setLightboxState({ item, mode: 'COMPARE' })}
                        className="group text-right rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-md transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      >
                        {/* Compact Dual-Thumbnail Preview */}
                        <div className="relative h-28 grid grid-cols-2 gap-px bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                          {/* Profile Thumbnail */}
                          <div className="relative bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden">
                            {hasProfile ? (
                              <img
                                src={item.userPhotoUrl!}
                                alt={item.employeeName}
                                loading="lazy"
                                className="w-full h-full object-cover object-top transition-transform duration-200 group-hover:scale-105"
                              />
                            ) : (
                              <User className="w-5 h-5 text-slate-300 dark:text-slate-600" />
                            )}
                          </div>

                          {/* Device Photo Thumbnail */}
                          <div className="relative bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden">
                            {hasDevice ? (
                              <img
                                src={item.bioPhotoDataUrl!}
                                alt={`وێنەی ئامێر ${item.enrollId}`}
                                loading="lazy"
                                className="w-full h-full object-cover object-top transition-transform duration-200 group-hover:scale-105"
                              />
                            ) : (
                              <ScanFace className="w-5 h-5 text-slate-300 dark:text-slate-600" />
                            )}
                          </div>

                          {/* Subtle Status Badge */}
                          <span className="absolute top-1.5 start-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/90 dark:bg-slate-900/85 text-[10px] font-medium text-slate-700 dark:text-slate-200 shadow-xs backdrop-blur-xs">
                            <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} />
                            {statusLabel}
                          </span>

                          {/* Hover Expand Overlay */}
                          <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/25 transition-colors flex items-center justify-center pointer-events-none">
                            <span className="opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition-all h-8 w-8 rounded-full bg-slate-900/80 text-white flex items-center justify-center shadow">
                              <ZoomIn className="w-3.5 h-3.5" />
                            </span>
                          </div>
                        </div>

                        {/* Compact Metadata */}
                        <div className="p-2.5 leading-snug">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.employeeName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5 min-w-0">
                            {item.departmentName && (
                              <span className="truncate">{item.departmentName}</span>
                            )}
                            {item.departmentName && (
                              <span className="text-slate-300 dark:text-slate-600 flex-shrink-0">·</span>
                            )}
                            <span className="font-mono tabular-nums flex-shrink-0" dir="ltr">
                              #{item.enrollId}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate mt-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                            {resolvedDeviceName}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Client-Side Pagination Footer */}
            <div className="rounded-b-2xl border-t border-slate-100 dark:border-slate-800 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#1a1d24]">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>پیشاندان:</span>
                <select
                  value={bioPageSize}
                  onChange={(e) => setBioPageSize(Number(e.target.value))}
                  aria-label="ژمارەی کارت لە پەڕەیەکدا"
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                >
                  {PHOTO_PAGE_SIZE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeBioPage <= 1}
                  onClick={() => setBioPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                  پێشوو
                </button>
                <button
                  type="button"
                  disabled={safeBioPage >= bioTotalPages}
                  onClick={() => setBioPage((p) => Math.min(bioTotalPages, p + 1))}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  دواتر
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ── Slide-Over Drawer: Device Commands Queue (hidden by default) ── */}
      {commandsDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]"
          onClick={() => setCommandsDrawerOpen(false)}
          dir="rtl"
        >
          <div
            className="w-full max-w-4xl h-full bg-white dark:bg-[#1a1d24] border-s border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center flex-shrink-0">
                  <Terminal className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    تۆماری فەرمانەکانی ئامێر
                  </h2>
                  {cmdDeviceFilter && (
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[11px] text-slate-500">
                        {deviceNameBySn.get(cmdDeviceFilter) || cmdDeviceFilter}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCmdDeviceFilter('')}
                        className="text-[11px] text-slate-400 hover:text-slate-700 underline cursor-pointer"
                      >
                        پیشاندانی هەمووان
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => commandsQuery.refetch()}
                  disabled={commandsQuery.isFetching}
                  title="نوێکردنەوە"
                  className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${commandsQuery.isFetching ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setCommandsDrawerOpen(false)}
                  aria-label="داخستن"
                  className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Drawer Filter Strip */}
            <div className="px-5 py-3 bg-slate-50/40 dark:bg-slate-800/20 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={cmdDeviceFilter}
                  onChange={(e) => setCmdDeviceFilter(e.target.value)}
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
                  value={cmdStatusFilter}
                  onChange={(e) => setCmdStatusFilter(e.target.value)}
                  className={`${CONTROL_CLS} min-w-[130px]`}
                  aria-label="فلتەری بارودۆخ"
                >
                  <option value="">هەموو بارودۆخەکان</option>
                  <option value="PENDING">PENDING</option>
                  <option value="SENT">SENT</option>
                  <option value="ACK_OK">ACK_OK</option>
                  <option value="ACK_ERROR">ACK_ERROR</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setConfirmAction({ type: 'CLEAR_PENDING' })}
                className="h-9 px-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 text-xs font-medium hover:bg-amber-100/80 dark:hover:bg-amber-950/50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Eraser className="w-3.5 h-3.5" />
                پاککردنەوەی PENDING
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-auto">
              {commandsQuery.isLoading ? (
                <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                  <span className="text-xs">خەریکی هێنانی فەرمانەکانە...</span>
                </div>
              ) : commands.length === 0 ? (
                <div className="py-20 text-center text-xs text-slate-500">
                  <Terminal className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                  هیچ فەرمانێک لە ڕیزدا نییە
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead className="sticky top-0 z-10">
                      <tr className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 whitespace-nowrap">
                        <th className="py-2.5 px-3 font-medium">ID</th>
                        <th className="py-2.5 px-3 font-medium">ئامێر</th>
                        <th className="py-2.5 px-3 font-medium">جۆری فەرمان</th>
                        <th className="py-2.5 px-3 font-medium">بارودۆخ</th>
                        <th className="py-2.5 px-3 font-medium text-center">Return</th>
                        <th className="py-2.5 px-3 font-medium">دروستکراو</th>
                        <th className="py-2.5 px-3 font-medium">وەڵامدراو</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {commands.map((cmd) => (
                        <tr key={cmd.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="py-2.5 px-3 font-mono text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap" dir="ltr">
                            #{cmd.seq}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-xs">
                            {renderDeviceCell(cmd.deviceSn, cmd.deviceName)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap">
                            {cmd.commandType}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-xs">
                            <CommandStatusBadge status={cmd.status} />
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap" dir="ltr">
                            {cmd.returnCode != null ? cmd.returnCode : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums" dir="ltr">
                            {fmtBaghdadDateTime(cmd.createdAt)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums" dir="ltr">
                            {fmtBaghdadDateTime(cmd.ackedAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Lightbox Modal for Employee Photos (ESC supported) ── */}
      {lightboxState && (() => {
        const { item, mode } = lightboxState;
        const resolvedDeviceName =
          item.deviceName ||
          (item.serialNumber ? deviceNameBySn.get(item.serialNumber) : null) ||
          item.serialNumber ||
          '—';
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
            onClick={() => setLightboxState(null)}
            dir="rtl"
          >
            <div
              className={`w-full ${mode === 'COMPARE' ? 'max-w-3xl' : 'max-w-lg'} bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {item.employeeName}
                    </span>
                    <span className="px-2 py-0.5 rounded-full font-mono text-[11px] font-medium bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200" dir="ltr">
                      #{item.enrollId}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 mt-0.5">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {resolvedDeviceName}
                    </span>
                    {item.serialNumber && resolvedDeviceName !== item.serialNumber && (
                      <span className="font-mono text-slate-400" dir="ltr">
                        ({item.serialNumber})
                      </span>
                    )}
                    {item.area && <span>· {item.area}</span>}
                    <span className="font-mono" dir="ltr">
                      · {fmtBaghdadDateTime(item.registeredAt)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxState((prev) =>
                        prev
                          ? {
                              ...prev,
                              mode:
                                prev.mode === 'COMPARE'
                                  ? item.bioPhotoDataUrl
                                    ? 'BIO'
                                    : 'PROFILE'
                                  : 'COMPARE',
                            }
                          : null,
                      )
                    }
                    className="h-8 px-2.5 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    {mode === 'COMPARE' ? 'تاک وێنە' : 'دوو وێنە'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxState(null)}
                    aria-label="داخستن"
                    className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-4 bg-slate-900">
                {mode === 'COMPARE' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2 text-center">
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-700 text-white">
                        وێنەی پڕۆفایل
                      </span>
                      <div className="aspect-[4/5] rounded-xl bg-slate-800 overflow-hidden flex items-center justify-center">
                        {item.userPhotoUrl ? (
                          <img src={item.userPhotoUrl} alt={item.employeeName} className="w-full h-full object-contain" />
                        ) : (
                          <User className="w-12 h-12 text-slate-500" />
                        )}
                      </div>
                    </div>
                    <div className="space-y-2 text-center">
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-600 text-white">
                        وێنەی ئامێر
                      </span>
                      <div className="aspect-[4/5] rounded-xl bg-slate-800 overflow-hidden flex items-center justify-center">
                        {item.bioPhotoDataUrl ? (
                          <img src={item.bioPhotoDataUrl} alt={`وێنەی ئامێر ${item.enrollId}`} className="w-full h-full object-contain" />
                        ) : (
                          <ScanFace className="w-12 h-12 text-slate-500" />
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <span className="px-3 py-0.5 rounded-full text-xs font-medium text-white bg-slate-700">
                      {mode === 'BIO' ? 'وێنەی ئامێر' : 'وێنەی پڕۆفایل'}
                    </span>
                    <img
                      src={mode === 'BIO' ? item.bioPhotoDataUrl || '' : item.userPhotoUrl || ''}
                      alt={item.employeeName}
                      className="max-h-[70vh] w-auto max-w-full rounded-xl object-contain"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Add Device Modal ── */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          onClick={() => !createDeviceMutation.isPending && setAddOpen(false)}
          dir="rtl"
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                زیادکردنی ئامێری نوێ
              </h2>
              <button
                type="button"
                onClick={() => !createDeviceMutation.isPending && setAddOpen(false)}
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="داخستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  ژمارەی زنجیرەیی (SN) *
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={addForm.serialNumber}
                  onChange={(e) => setAddForm((f) => ({ ...f, serialNumber: e.target.value }))}
                  className={`${INPUT_CLS} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  ناوی ئامێر *
                </label>
                <input
                  type="text"
                  value={addForm.name}
                  onChange={(e) => setAddForm((f) => ({ ...f, name: e.target.value }))}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  ناوچە (Area)
                </label>
                <input
                  type="text"
                  value={addForm.area}
                  onChange={(e) => setAddForm((f) => ({ ...f, area: e.target.value }))}
                  className={INPUT_CLS}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    ناونیشانی IP
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={addForm.ipAddress}
                    onChange={(e) => setAddForm((f) => ({ ...f, ipAddress: e.target.value }))}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Timezone (UTC+)
                  </label>
                  <input
                    type="number"
                    dir="ltr"
                    value={addForm.timezone}
                    onChange={(e) => setAddForm((f) => ({ ...f, timezone: e.target.value }))}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    ئامێری تۆمارکردن (HR)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={addForm.isEnrollmentStation}
                    onClick={() => setAddForm((f) => ({ ...f, isEnrollmentStation: !f.isEnrollmentStation }))}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                      addForm.isEnrollmentStation ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        addForm.isEnrollmentStation ? '-translate-x-4' : '-translate-x-1'
                      }`}
                    />
                  </button>
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    هاوکاتکردنی خۆکار (Auto-Sync)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={addForm.autoSyncBiometrics}
                    onClick={() => setAddForm((f) => ({ ...f, autoSyncBiometrics: !f.autoSyncBiometrics }))}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                      addForm.autoSyncBiometrics ? 'bg-slate-900 dark:bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        addForm.autoSyncBiometrics ? '-translate-x-4' : '-translate-x-1'
                      }`}
                    />
                  </button>
                </label>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                پاشگەزبوونەوە
              </button>
              <button
                type="button"
                disabled={createDeviceMutation.isPending || !addForm.serialNumber.trim() || !addForm.name.trim()}
                onClick={() => createDeviceMutation.mutate()}
                className="h-9 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {createDeviceMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                زیادکردن
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Edit Device Modal ── */}
      {editingDevice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          onClick={() => !updateDeviceMutation.isPending && setEditingDevice(null)}
          dir="rtl"
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                دەستکاریکردنی ئامێر —{' '}
                <span className="font-mono text-sm text-slate-500" dir="ltr">
                  {editingDevice.serialNumber}
                </span>
              </h2>
              <button
                type="button"
                onClick={() => !updateDeviceMutation.isPending && setEditingDevice(null)}
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex-shrink-0"
                aria-label="داخستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  ناوی ئامێر
                </label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  ناوچە (Area)
                </label>
                <input
                  type="text"
                  value={editForm.area}
                  onChange={(e) => setEditForm((f) => ({ ...f, area: e.target.value }))}
                  className={INPUT_CLS}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    ناونیشانی IP
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={editForm.ipAddress}
                    onChange={(e) => setEditForm((f) => ({ ...f, ipAddress: e.target.value }))}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Timezone (UTC+)
                  </label>
                  <input
                    type="number"
                    dir="ltr"
                    value={editForm.timezone}
                    onChange={(e) => setEditForm((f) => ({ ...f, timezone: e.target.value }))}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    چالاککردنی وەرگرتنی پەنجەمۆر
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={editForm.isActive}
                    onClick={() => setEditForm((f) => ({ ...f, isActive: !f.isActive }))}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                      editForm.isActive
                        ? 'bg-slate-900 dark:bg-emerald-500'
                        : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        editForm.isActive ? '-translate-x-4' : '-translate-x-1'
                      }`}
                    />
                  </button>
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200 block">
                      ئامێری تۆمارکردن (HR)
                    </span>
                    <span className="text-[10px] text-slate-400">
                      پەنجەمۆر/ڕوخساری نوێ خۆکارانە دەنێردرێت بۆ ئامێرەکانی تر
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={editForm.isEnrollmentStation}
                    onClick={() => setEditForm((f) => ({ ...f, isEnrollmentStation: !f.isEnrollmentStation }))}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer flex-shrink-0 ${
                      editForm.isEnrollmentStation ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        editForm.isEnrollmentStation ? '-translate-x-4' : '-translate-x-1'
                      }`}
                    />
                  </button>
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    هاوکاتکردنی خۆکار (Auto-Sync)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={editForm.autoSyncBiometrics}
                    onClick={() => setEditForm((f) => ({ ...f, autoSyncBiometrics: !f.autoSyncBiometrics }))}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                      editForm.autoSyncBiometrics ? 'bg-slate-900 dark:bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        editForm.autoSyncBiometrics ? '-translate-x-4' : '-translate-x-1'
                      }`}
                    />
                  </button>
                </label>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingDevice(null)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                هەڵوەشاندنەوە
              </button>
              <button
                type="button"
                disabled={updateDeviceMutation.isPending || !editForm.name.trim()}
                onClick={() =>
                  updateDeviceMutation.mutate({
                    id: editingDevice.id,
                    data: {
                      name: editForm.name.trim(),
                      area: editForm.area.trim() || null,
                      ipAddress: editForm.ipAddress.trim() || null,
                      timezone: Number(editForm.timezone) || 3,
                      isActive: editForm.isActive,
                      isEnrollmentStation: editForm.isEnrollmentStation,
                      autoSyncBiometrics: editForm.autoSyncBiometrics,
                    },
                  })
                }
                className="h-9 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {updateDeviceMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                پاشەکەوتکردن
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Confirmation Modal (All commands + CLEAR typing guard) ── */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          onClick={() => !isActionPending && closeConfirmModal()}
          dir="rtl"
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {confirmAction.type === 'SYNC_USERS' && 'هاوکاتکردنی کارمەندان و بایۆمەتری'}
                {confirmAction.type === 'DATA_QUERY' && 'گەڕانی داتا (ATTLOG)'}
                {confirmAction.type === 'UPLOAD_TRANSACTION' && 'ناردنەوەی تۆمارەکان'}
                {confirmAction.type === 'DELETE_USER' && 'سڕینەوەی بەکارهێنەر لە ئامێرەکان'}
                {confirmAction.type === 'SYNC_TIME' && 'هاوکاتکردنی کات (بەغدا +03:00)'}
                {confirmAction.type === 'REBOOT' && 'ڕیبووتکردنی ئامێرەکان'}
                {confirmAction.type === 'CLEAR_PENDING' && 'پاککردنەوەی فەرمانە چاوەڕوانەکان'}
                {confirmAction.type === 'CLEAR_LOG' && 'سڕینەوەی لۆگی پەنجەمۆرەکان'}
                {confirmAction.type === 'DELETE_DEVICE' && 'سڕینەوەی ئامێر'}
                {confirmAction.type === 'CLEAR_DATA' && 'ئاگاداری مەترسیدار: سڕینەوەی هەموو داتا'}
              </h2>
              <button
                type="button"
                onClick={() => !isActionPending && closeConfirmModal()}
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex-shrink-0"
                aria-label="داخستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {confirmAction.type === 'SYNC_USERS' && (
                <>
                  <p>
                    هەموو کارمەندە چالاکەکان (خاوەن Enroll ID) دەنێردرێن بۆ {selectedSns.length} ئامێر.
                  </p>
                  <label className="flex items-center gap-2.5 text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeBiometrics}
                      onChange={(e) => setIncludeBiometrics(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-slate-900 dark:accent-slate-100"
                    />
                    هاوکاتکردنی پەنجەمۆر، ڕوخسار و وێنە (Biometrics)
                  </label>
                </>
              )}

              {confirmAction.type === 'DATA_QUERY' && (
                <p>
                  فەرمانی <span className="font-mono text-slate-800 dark:text-slate-100">DATA QUERY ATTLOG</span> دەنێردرێت بۆ {selectedSns.length} ئامێر.
                </p>
              )}

              {confirmAction.type === 'UPLOAD_TRANSACTION' && (
                <p>
                  داوای ناردنەوەی تۆمارەکان (<span className="font-mono text-slate-800 dark:text-slate-100">CHECK</span>) دەکرێت لە {selectedSns.length} ئامێر.
                </p>
              )}

              {confirmAction.type === 'DELETE_USER' && (
                <>
                  <p>
                    {selectedSns.length > 0
                      ? `بەکارهێنەر لە ${selectedSns.length} ئامێری دیاریکراو دەسڕدرێتەوە.`
                      : 'بەکارهێنەر لە هەموو ئامێرە تۆمارکراوەکان دەسڕدرێتەوە.'}
                  </p>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Enroll ID / PIN
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={deleteEnrollId}
                      onChange={(e) => setDeleteEnrollId(e.target.value)}
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </div>
                </>
              )}

              {confirmAction.type === 'SYNC_TIME' && (
                <p>کاتی {selectedSns.length} ئامێر هاوکات دەکرێت لەگەڵ کاتی بەغدا (+03:00).</p>
              )}

              {confirmAction.type === 'REBOOT' && (
                <p>دڵنیایت دەتەوێت {selectedSns.length} ئامێر ڕیبووت بکەیتەوە؟</p>
              )}

              {confirmAction.type === 'CLEAR_PENDING' && (
                <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 text-blue-800 dark:text-blue-200 flex items-start gap-2">
                  <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>
                    {cmdDeviceFilter && commandsDrawerOpen
                      ? `هەموو فەرمانە PENDINGـەکان بۆ ئامێری ${deviceNameBySn.get(cmdDeviceFilter) || cmdDeviceFilter} پاک دەکرێنەوە.`
                      : selectedSns.length > 0
                        ? `هەموو فەرمانە PENDINGـەکان بۆ ${selectedSns.length} ئامێری دیاریکراو پاک دەکرێنەوە.`
                        : 'هەموو فەرمانە PENDINGـەکان بۆ هەموو ئامێرەکان پاک دەکرێنەوە.'}
                  </span>
                </div>
              )}

              {confirmAction.type === 'DELETE_DEVICE' && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>
                    دڵنیایت دەتەوێت ئامێری{' '}
                    <strong>
                      {confirmAction.device?.name} ({confirmAction.device?.serialNumber})
                    </strong>{' '}
                    بسڕیتەوە؟
                  </span>
                </div>
              )}

              {confirmAction.type === 'CLEAR_LOG' && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>
                    تەنها لۆگی ناو {selectedSns.length} ئامێر دەسڕدرێتەوە (داتای سێرڤەر پارێزراوە).
                  </span>
                </div>
              )}

              {confirmAction.type === 'CLEAR_DATA' && (
                <>
                  <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>
                      ئەم فەرمانە هەموو کارمەند، پەنجەمۆر، ڕوخسار و لۆگەکانی ناو {selectedSns.length} ئامێر بە تەواوی دەسڕێتەوە!
                    </span>
                  </div>
                  <label className="flex items-center gap-2.5 text-rose-700 dark:text-rose-300 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clearDataChecked}
                      onChange={(e) => setClearDataChecked(e.target.checked)}
                      className="h-4 w-4 rounded border-rose-300 accent-rose-600"
                    />
                    تێگەیشتم و دڵنیام لە سڕینەوەی هەموو داتای ئامێرەکان
                  </label>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      بۆ دڵنیایی بنووسە &quot;CLEAR&quot;
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={clearDataPhrase}
                      onChange={(e) => setClearDataPhrase(e.target.value)}
                      placeholder="CLEAR"
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </div>
                </>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeConfirmModal}
                disabled={isActionPending}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                پاشگەزبوونەوە
              </button>
              <button
                type="button"
                disabled={
                  isActionPending ||
                  (confirmAction.type === 'DELETE_USER' && !deleteEnrollId.trim()) ||
                  (confirmAction.type === 'CLEAR_DATA' &&
                    (!clearDataChecked || clearDataPhrase.trim().toUpperCase() !== 'CLEAR'))
                }
                onClick={handleExecuteConfirm}
                className={`h-9 px-4 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  confirmAction.type === 'CLEAR_DATA' ||
                  confirmAction.type === 'DELETE_USER' ||
                  confirmAction.type === 'DELETE_DEVICE'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : confirmAction.type === 'REBOOT' || confirmAction.type === 'CLEAR_LOG'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
                }`}
              >
                {isActionPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                جێبەجێکردن
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
