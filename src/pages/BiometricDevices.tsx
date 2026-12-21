import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Chip,
  Switch,
  Button,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  CircularProgress,
  Tooltip,
  Alert,
} from '@mui/material';
import {
  Fingerprint,
  RefreshCw,
  Edit2,
  Wifi,
  WifiOff,
  Server,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Copy,
} from 'lucide-react';
import { biometricApi, BiometricDeviceRow, BiometricPunchRow } from '../services/api';
import { toast } from '../lib/toast';

const ONLINE_THRESHOLD_MS = 5 * 60 * 1000;

function isDeviceOnline(lastSeenAt: string | null): boolean {
  if (!lastSeenAt) return false;
  const ts = new Date(lastSeenAt).getTime();
  return Number.isFinite(ts) && Date.now() - ts <= ONLINE_THRESHOLD_MS;
}

function fmtBaghdadDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function PunchStatusChip({ punch }: { punch: BiometricPunchRow }) {
  if (!punch.processed) {
    if (punch.error === 'UNMAPPED_ENROLL_ID') {
      return (
        <Chip
          size="small"
          icon={<AlertTriangle size={13} />}
          label="ID نەناسراوە (نەبەستراوە)"
          sx={{ bgcolor: '#fef2f2', color: '#dc2626', fontWeight: 700 }}
        />
      );
    }
    return (
      <Chip
        size="small"
        label={punch.error || 'چاوەڕوانە'}
        sx={{ bgcolor: '#fef3c7', color: '#d97706', fontWeight: 700 }}
      />
    );
  }

  if (punch.error === 'DUPLICATE_COOLDOWN') {
    return (
      <Chip
        size="small"
        label="دووبارە (٦٠ چرکە)"
        sx={{ bgcolor: '#f1f5f9', color: '#475569', fontWeight: 600 }}
      />
    );
  }

  if (punch.error === 'ALREADY_CLOCKED_OUT') {
    return (
      <Chip
        size="small"
        label="پێشتر دەرچووە"
        sx={{ bgcolor: '#fff7ed', color: '#c2410c', fontWeight: 600 }}
      />
    );
  }

  if (punch.error) {
    return (
      <Chip
        size="small"
        label={punch.error}
        sx={{ bgcolor: '#fef3c7', color: '#b45309', fontWeight: 600 }}
      />
    );
  }

  return (
    <Chip
      size="small"
      icon={<CheckCircle2 size={13} />}
      label="تۆمارکرا"
      sx={{ bgcolor: '#ecfdf5', color: '#059669', fontWeight: 700 }}
    />
  );
}

export default function BiometricDevices() {
  const queryClient = useQueryClient();
  const [deviceFilter, setDeviceFilter] = useState<string>('');
  const [processedFilter, setProcessedFilter] = useState<string>('');
  const [editingDevice, setEditingDevice] = useState<BiometricDeviceRow | null>(null);
  const [editForm, setEditForm] = useState({ name: '', location: '', isActive: true });

  const admsEndpoint = typeof window !== 'undefined'
    ? `${window.location.origin}/iclock/cdata`
    : '/iclock/cdata';

  const devicesQuery = useQuery({
    queryKey: ['biometric-devices'],
    queryFn: () => biometricApi.getDevices(),
    refetchInterval: 15_000,
  });

  const punchesQuery = useQuery({
    queryKey: ['biometric-punches', { deviceSn: deviceFilter, processed: processedFilter }],
    queryFn: () =>
      biometricApi.getPunches({
        deviceSn: deviceFilter || undefined,
        processed: processedFilter || undefined,
      }),
    refetchInterval: 15_000,
  });

  const updateDeviceMutation = useMutation({
    mutationFn: (vars: { id: string; data: { name?: string; location?: string | null; isActive?: boolean } }) =>
      biometricApi.updateDevice(vars.id, vars.data),
    onSuccess: () => {
      toast.success('ئامێرەکە نوێکرایەوە');
      setEditingDevice(null);
      queryClient.invalidateQueries({ queryKey: ['biometric-devices'] });
    },
    onError: (err: any) => toast.error(err?.message || 'نوێکردنەوەی ئامێر سەرکەوتوو نەبوو'),
  });

  const openEditModal = (device: BiometricDeviceRow) => {
    setEditForm({
      name: device.name,
      location: device.location || '',
      isActive: device.isActive,
    });
    setEditingDevice(device);
  };

  const handleRefresh = () => {
    devicesQuery.refetch();
    punchesQuery.refetch();
  };

  const copyAdmsUrl = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(admsEndpoint);
      toast.success('لینکی ADMS کۆپی کرا');
    }
  };

  const devices = devicesQuery.data || [];
  const punches = punchesQuery.data || [];

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }} dir="rtl">
      <Box sx={{ mb: 4, display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'space-between', alignItems: 'center' }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, mb: 0.75, display: 'flex', alignItems: 'center', gap: 1.5, color: '#1e293b' }}>
            <Fingerprint size={32} className="text-indigo-600" />
            ئامێرەکانی پەنجەمۆر (ZKTeco ADMS)
          </Typography>
          <Typography variant="body2" sx={{ color: '#64748b' }}>
            چاودێریکردنی ئامێرە بەستراوەکان و جوڵەی ڕاستەوخۆی پەنجەمۆر بێ پێویستی بە BioTime
          </Typography>
        </Box>
        <Button
          variant="outlined"
          startIcon={<RefreshCw size={16} />}
          onClick={handleRefresh}
          disabled={devicesQuery.isFetching || punchesQuery.isFetching}
          sx={{ borderRadius: 2, fontWeight: 600 }}
        >
          نوێکردنەوە
        </Button>
      </Box>

      {/* ADMS Endpoint Guide */}
      <Alert
        severity="info"
        icon={<Server size={20} />}
        sx={{ mb: 4, borderRadius: 3, alignItems: 'center' }}
        action={
          <Button size="small" startIcon={<Copy size={14} />} onClick={copyAdmsUrl} sx={{ fontWeight: 700 }}>
            کۆپی
          </Button>
        }
      >
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          ناونیشانی Cloud Server (ADMS) بۆ ڕێکخستنی ناو ئامێری ZKTeco:
        </Typography>
        <Typography variant="caption" sx={{ fontFamily: 'monospace', direction: 'ltr', display: 'inline-block', mt: 0.5 }}>
          {admsEndpoint}
        </Typography>
      </Alert>

      {/* Devices Section */}
      <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none', mb: 4 }}>
        <CardContent sx={{ p: 3 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2.5 }}>
            <Typography variant="h6" sx={{ fontWeight: 700, color: '#1e293b' }}>
              ئامێرە تۆمارکراوەکان ({devices.length})
            </Typography>
          </Box>

          {devicesQuery.isLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
              <CircularProgress size={28} />
            </Box>
          ) : devices.length === 0 ? (
            <Box sx={{ textAlign: 'center', py: 6, color: '#64748b' }}>
              <Fingerprint size={40} className="mx-auto mb-2 text-slate-300" />
              <Typography variant="body1" fontWeight={600}>هیچ ئامێرێک هێشتا پەیوەندی نەکردووە</Typography>
              <Typography variant="caption">
                کاتێک ئامێری ZKTeco ناونیشانی ADMS بۆ سێرڤەر دەنووسرێت، بە ئۆتۆماتیکی لێرە دەردەکەوێت.
              </Typography>
            </Box>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 text-start font-bold">ناوی ئامێر</th>
                    <th className="py-3 px-4 text-start font-bold">ژمارەی زنجیرەیی (SN)</th>
                    <th className="py-3 px-4 text-start font-bold">شوێن</th>
                    <th className="py-3 px-4 text-start font-bold">پەیوەندی</th>
                    <th className="py-3 px-4 text-start font-bold">دوایین چالاکی</th>
                    <th className="py-3 px-4 text-start font-bold">چالاک</th>
                    <th className="py-3 px-4 text-start font-bold">کردار</th>
                  </tr>
                </thead>
                <tbody>
                  {devices.map((dev) => {
                    const online = isDeviceOnline(dev.lastSeenAt);
                    return (
                      <tr key={dev.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-semibold text-slate-800">{dev.name}</td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">{dev.serialNumber}</td>
                        <td className="py-3 px-4 text-slate-600">{dev.location || '—'}</td>
                        <td className="py-3 px-4">
                          <Chip
                            size="small"
                            icon={online ? <Wifi size={13} /> : <WifiOff size={13} />}
                            label={online ? 'سەرهێڵ (Online)' : 'دەرەوەی هێڵ (Offline)'}
                            sx={{
                              bgcolor: online ? '#ecfdf5' : '#f1f5f9',
                              color: online ? '#059669' : '#64748b',
                              fontWeight: 700,
                            }}
                          />
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 font-mono" dir="ltr">
                          {fmtBaghdadDateTime(dev.lastSeenAt)}
                        </td>
                        <td className="py-3 px-4">
                          <Switch
                            size="small"
                            checked={dev.isActive}
                            disabled={updateDeviceMutation.isPending}
                            onChange={(e) =>
                              updateDeviceMutation.mutate({
                                id: dev.id,
                                data: { isActive: e.target.checked },
                              })
                            }
                          />
                        </td>
                        <td className="py-3 px-4">
                          <Tooltip title="دەستکاریکردن">
                            <IconButton size="small" onClick={() => openEditModal(dev)}>
                              <Edit2 size={16} />
                            </IconButton>
                          </Tooltip>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Live Punches Section */}
      <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
        <CardContent sx={{ p: 3 }}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Clock size={20} className="text-indigo-600" />
              <Typography variant="h6" sx={{ fontWeight: 700, color: '#1e293b' }}>
                تۆمارە ڕاستەوخۆکانی ئامێر (دوایین ١٠٠)
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
              <FormControl size="small" sx={{ minWidth: 180 }}>
                <InputLabel>ئامێر</InputLabel>
                <Select
                  value={deviceFilter}
                  label="ئامێر"
                  onChange={(e) => setDeviceFilter(e.target.value)}
                >
                  <MenuItem value="">هەموو ئامێرەکان</MenuItem>
                  {devices.map((d) => (
                    <MenuItem key={d.id} value={d.serialNumber}>
                      {d.name} ({d.serialNumber})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel>بارودۆخ</InputLabel>
                <Select
                  value={processedFilter}
                  label="بارودۆخ"
                  onChange={(e) => setProcessedFilter(e.target.value)}
                >
                  <MenuItem value="">هەموو</MenuItem>
                  <MenuItem value="true">چارەسەرکراو</MenuItem>
                  <MenuItem value="false">چارەسەرنەکراو / هەڵە</MenuItem>
                </Select>
              </FormControl>
            </Box>
          </Box>

          {punchesQuery.isLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
              <CircularProgress size={28} />
            </Box>
          ) : punches.length === 0 ? (
            <Box sx={{ textAlign: 'center', py: 6, color: '#64748b' }}>
              <Typography variant="body1" fontWeight={600}>هیچ تۆمارێکی پەنجەمۆر نەدۆزرایەوە</Typography>
            </Box>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 text-start font-bold">کاتی پەنجەمۆر (بەغدا)</th>
                    <th className="py-3 px-4 text-start font-bold">کارمەند</th>
                    <th className="py-3 px-4 text-start font-bold">Enroll ID</th>
                    <th className="py-3 px-4 text-start font-bold">ئامێر (SN)</th>
                    <th className="py-3 px-4 text-start font-bold">State / Verify</th>
                    <th className="py-3 px-4 text-start font-bold">بارودۆخ</th>
                  </tr>
                </thead>
                <tbody>
                  {punches.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs text-slate-700" dir="ltr">
                        {fmtBaghdadDateTime(p.punchTime)}
                      </td>
                      <td className="py-3 px-4">
                        {p.employee ? (
                          <Box>
                            <Typography variant="body2" fontWeight={700} color="#1e293b">
                              {p.employee.firstName} {p.employee.lastName}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {p.employee.employeeId}
                              {p.employee.department?.name ? ` • ${p.employee.department.name}` : ''}
                            </Typography>
                          </Box>
                        ) : (
                          <Typography variant="caption" color="error">
                            نەبەستراوەتەوە
                          </Typography>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-bold text-indigo-700">{p.enrollId}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">{p.deviceSn}</td>
                      <td className="py-3 px-4 text-xs text-slate-500 font-mono">
                        {p.inOutState ?? '—'} / {p.verifyMode ?? '—'}
                      </td>
                      <td className="py-3 px-4">
                        <PunchStatusChip punch={p} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Device Dialog */}
      <Dialog
        open={Boolean(editingDevice)}
        onClose={() => !updateDeviceMutation.isPending && setEditingDevice(null)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ fontWeight: 700 }}>
          دەستکاریکردنی ئامێر — {editingDevice?.serialNumber}
        </DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
          <TextField
            fullWidth
            size="small"
            label="ناوی ئامێر"
            value={editForm.name}
            onChange={(e) => setEditForm(f => ({ ...f, name: e.target.value }))}
          />
          <TextField
            fullWidth
            size="small"
            label="شوێن"
            placeholder="بۆ نموونە: دەرگای سەرەکی"
            value={editForm.location}
            onChange={(e) => setEditForm(f => ({ ...f, location: e.target.value }))}
          />
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="body2" fontWeight={600}>چالاککردنی وەرگرتنی پەنجەمۆر</Typography>
            <Switch
              checked={editForm.isActive}
              onChange={(e) => setEditForm(f => ({ ...f, isActive: e.target.checked }))}
            />
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button
            variant="outlined"
            onClick={() => setEditingDevice(null)}
            disabled={updateDeviceMutation.isPending}
          >
            پاشگەزبوونەوە
          </Button>
          <Button
            variant="contained"
            disabled={updateDeviceMutation.isPending || !editForm.name.trim()}
            onClick={() =>
              editingDevice &&
              updateDeviceMutation.mutate({
                id: editingDevice.id,
                data: {
                  name: editForm.name.trim(),
                  location: editForm.location.trim() || null,
                  isActive: editForm.isActive,
                },
              })
            }
          >
            پاشەکەوتکردن
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
