import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Card, CardContent, Grid, Button, Chip, TextField,
  Dialog, DialogTitle, DialogContent, DialogActions, Alert,
  Skeleton, IconButton, Tooltip, MenuItem, Divider, InputAdornment,
  FormGroup, FormControlLabel, Checkbox
} from '@mui/material';
import {
  Building2, Users, Plus, Shield, PauseCircle, PlayCircle,
  RefreshCw, Globe, BarChart3, Pencil, MapPin, Navigation, LayoutGrid, Trash2, AlertTriangle,
  LayoutDashboard
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { toast } from '../lib/toast';

const API = '/api/super-admin';

function request(path: string, opts: RequestInit = {}) {
  const token = localStorage.getItem('hospital_hr_token');
  return fetch(path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...opts.headers,
    },
  }).then(async r => {
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'Request failed');
    return data;
  });
}

const EMPTY_FORM = {
  name: '', slug: '', industry: '', primaryColor: '#111827', accentColor: '#3B82F6',
  adminEmail: '', adminPassword: '', adminFirstName: '', adminLastName: '',
  latitude: '', longitude: '', attendanceRadius: '100',
};

type EditForm = {
  name: string; slug: string; industry: string;
  primaryColor: string; accentColor: string;
  latitude: string; longitude: string; attendanceRadius: string;
  adminEmail: string; adminPassword: string;
  enabledFeatures: string[];
};

// ── Exhaustive per-page module definitions (22 items, 5 sections) ────────────
// One entry per distinct sidebar route — exact 1-to-1 mapping.
// Keys use underscore_format to avoid ambiguity with old hyphen legacy keys.
const MODULE_GROUPS: {
  group: string;
  modules: { key: string; label: string; description: string; core?: boolean }[];
}[] = [
  {
    group: 'گشتی',
    modules: [
      { key: 'dashboard', label: 'داشبۆرد', description: 'داشبۆردی سەرەکی و ئامارەکان', core: true },
    ],
  },
  {
    group: 'سەرچاوە مرۆییەکان',
    modules: [
      { key: 'staff_add',     label: 'زیادکردنی کارمەند',           description: 'تۆمارکردنی کارمەندی نوێ' },
      { key: 'staff_list',    label: 'لیستی کارمەندان',             description: 'بینین و دەستکاری پرۆفایلی کارمەندان' },
      { key: 'departments',   label: 'بەشەکان',                     description: 'دروستکردن و پێکهاتەی بەشەکان' },
      { key: 'recruitment',   label: 'پاڵپشتی',                     description: 'پرۆسەی کرێکارگرتن و بەڕێوەبردنی داواکاران' },
      { key: 'compliance',    label: 'پابەندبوون و مۆڵەتنامەکان',  description: 'شوێنپێکەوتنی مۆڵەت و بەڵگەنامەی فەرمی' },
      { key: 'orgchart',      label: 'هێڵکاری کارگێڕی',            description: 'پێکهاتەی بەصری کۆمپانیا' },
      { key: 'performance',   label: 'هەڵسەنگاندن و پاداشت',       description: 'پێداچوونەوە و نمرەدانی کارمەند' },
      { key: 'announcements', label: 'ئاگادارییەکان',               description: 'بڵاوکردنەوەی سراسری کۆمپانیا' },
      { key: 'reports',       label: 'ڕاپۆرتەکان',                  description: 'شیکاری HR و مووچە' },
      { key: 'accounting',    label: 'سەنتەری ژمێریاری',            description: 'پەیامی داراری و تۆمارەکان' },
    ],
  },
  {
    group: 'کارگێڕی',
    modules: [
      { key: 'shifts',          label: 'بەڕێوەبردنی شفتەکان',       description: 'دروستکردن و ڕێکخستنی شفتەکان' },
      { key: 'attendance_log',  label: 'ئامادەبوون',                 description: 'تۆماری هاتن و ڕۆیشتنی ڕۆژانە' },
      { key: 'attendance_auto', label: 'ئۆتۆماتیک',                  description: 'ڕێکخستنی ئۆتۆماتیکی ئامادەبوون' },
      { key: 'schedules',       label: 'خشتەکان',                    description: 'خشتەی دەوامی کارمەندان' },
      { key: 'leave_dashboard', label: 'تەختەی زانیاری مۆڵەت',      description: 'داشبۆردی سەرەکی مۆڵەتەکان' },
      { key: 'leave_requests',  label: 'داواکاری مۆڵەت',             description: 'بینین و پەسەندکردنی مۆڵەتەکان' },
    ],
  },
  {
    group: 'داراییات',
    modules: [
      { key: 'payroll', label: 'مووچە', description: 'جێبەجێکردن و بەڕێوەبردنی مووچە' },
    ],
  },
  {
    group: 'سیستەم',
    modules: [
      { key: 'personal_details', label: 'زانیارییە کەسییەکان',        description: 'پەڕەی زانیاری تاکەکەسی' },
      { key: 'settings',         label: 'ڕێکخستنەکان',               description: 'ڕێکخستنە گشتییەکانی سیستەم' },
      { key: 'access_control',   label: 'کۆنترۆڵی دەستپێگەیشتن',     description: 'بەڕێوەبردنی ڕۆڵەکان و RBAC' },
      { key: 'permissions',      label: 'دەسەڵاتەکان',               description: 'پێدانی دەسەڵات بە کارمەندان' },
    ],
  },
];

// Flat list derived automatically — single source of truth for default feature sets
const ALL_MODULE_KEYS = MODULE_GROUPS.flatMap(g => g.modules.map(m => m.key));

export default function SuperAdminDashboard() {
  const { user } = useAuth();
  const { refreshTenant } = useTenant();
  const navigate = useNavigate();
  const [stats, setStats] = useState<any>(null);
  const [tenants, setTenants] = useState<any[]>([]);
  const [industries, setIndustries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });

  const [editOpen, setEditOpen] = useState(false);
  const [editTenant, setEditTenant] = useState<any>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({
    name: '', slug: '', industry: '', primaryColor: '#111827', accentColor: '#3B82F6',
    latitude: '', longitude: '', attendanceRadius: '100',
    adminEmail: '', adminPassword: '',
    enabledFeatures: ALL_MODULE_KEYS,
  });

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTenant, setDeleteTenant] = useState<any>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const showSnack = (message: string, severity: 'success' | 'error' = 'success') =>
    severity === 'error' ? toast.error(message) : toast.success(message);

  // Initial load — shows full skeleton while fetching for the first time.
  // Post-mutation calls use silent=true so the list updates in the background
  // without flashing a loading skeleton after every Create / Update / Delete.
  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [s, t, i] = await Promise.all([
        request(`${API}/stats`),
        request(`${API}/tenants`),
        request(`${API}/industries`),
      ]);
      setStats(s);
      setTenants(t);
      setIndustries(i);
    } catch (e: any) {
      showSnack(e.message, 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const handleCreate = async () => {
    if (!form.name || !form.slug || !form.adminEmail || !form.adminPassword || !form.adminFirstName || !form.adminLastName) {
      setCreateError('All required fields must be filled (Name, Slug, Admin First Name, Last Name, Email and Password).');
      return;
    }
    setSubmitting(true);
    setCreateError(null);
    try {
      await request(`${API}/tenants`, { method: 'POST', body: JSON.stringify(form) });
      showSnack('Tenant created successfully!');
      setCreateOpen(false);
      setCreateError(null);
      setForm({ ...EMPTY_FORM });
      loadData(true);
    } catch (e: any) {
      setCreateError(e.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * Normalize feature keys from any historical format into the current
   * underscore-keyed granular format used by MODULE_GROUPS.
   *
   * Handles three generations of keys:
   *   Gen 1 (group keys)   : 'staff', 'attendance', 'leave'
   *   Gen 2 (hyphen keys)  : 'roster', 'leave-dashboard', 'attendance-automation', 'access-control'
   *   Gen 3 (current)      : 'staff_add', 'attendance_log', 'schedules', 'leave_requests', …
   *
   * Also always injects system-page keys (personal_details, settings, …) so
   * existing tenants never silently lose access to those always-visible pages.
   */
  function expandLegacyFeatures(raw: string[]): string[] {
    const set = new Set(raw);

    // ── Gen-1: expand old group keys (only when no granular sub-keys exist) ──
    const hasGranularStaff      = set.has('staff_add')  || set.has('staff_list');
    const hasGranularAttendance = set.has('attendance_log') || set.has('shifts') ||
                                  set.has('schedules')  || set.has('attendance_auto');
    const hasGranularLeave      = set.has('leave_dashboard') || set.has('leave_requests');

    if (set.has('staff') && !hasGranularStaff) {
      set.add('staff_add');
      set.add('staff_list');
      set.delete('staff');
    }
    if (set.has('attendance') && !hasGranularAttendance) {
      set.add('shifts');
      set.add('attendance_log');
      set.add('attendance_auto');
      set.add('schedules');
      set.delete('attendance');
    }
    if (set.has('leave') && !hasGranularLeave) {
      set.add('leave_dashboard');
      set.add('leave_requests');
      set.delete('leave');
    }

    // ── Gen-2: rename hyphen keys → underscore keys ───────────────────────
    const HYPHEN_MAP: Record<string, string> = {
      'roster':                'schedules',
      'leave-dashboard':       'leave_dashboard',
      'attendance-automation': 'attendance_auto',
      'access-control':        'access_control',
      'profile':               'personal_details',
    };
    Object.entries(HYPHEN_MAP).forEach(([old, next]) => {
      if (set.has(old)) { set.add(next); set.delete(old); }
    });

    // ── System pages: always inject — they were always-visible before ─────
    (['personal_details', 'settings', 'access_control', 'permissions'] as const)
      .forEach(k => set.add(k));

    return Array.from(set);
  }

  const openEdit = (tenant: any) => {
    setEditTenant(tenant);
    setEditError(null);
    setEditForm({
      name:             tenant.name ?? '',
      slug:             tenant.slug ?? '',
      industry:         tenant.industry ?? '',
      primaryColor:     tenant.primaryColor ?? '#111827',
      accentColor:      tenant.accentColor  ?? '#3B82F6',
      latitude:         tenant.latitude  != null ? String(tenant.latitude)  : '',
      longitude:        tenant.longitude != null ? String(tenant.longitude) : '',
      attendanceRadius: tenant.attendanceRadius != null ? String(tenant.attendanceRadius) : '100',
      adminEmail:       tenant.adminEmail ?? '',
      adminPassword:    '',
      // Always expand legacy group keys so the modal shows the correct
      // granular state and saves individual keys to the DB from this point on.
      enabledFeatures: Array.isArray(tenant.enabledFeatures)
        ? expandLegacyFeatures(tenant.enabledFeatures)
        : ALL_MODULE_KEYS,
    });
    setEditOpen(true);
  };

  const handleEdit = async () => {
    if (!editTenant) return;
    setEditSubmitting(true);
    setEditError(null);
    try {
      const payload: any = { ...editForm };
      // Only send adminPassword if the Super Admin typed a new one
      if (!payload.adminPassword) delete payload.adminPassword;
      await request(`${API}/tenants/${editTenant.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      showSnack('Tenant updated successfully!');
      setEditOpen(false);
      setEditError(null);
      setEditTenant(null);
      loadData(true);
      // Signal every same-origin tab to immediately re-fetch branding.
      // The storage event fires on OTHER tabs (not the current one), so
      // also call refreshTenant() for the current tab.
      localStorage.setItem('branding_updated', String(Date.now()));
      refreshTenant();
    } catch (e: any) {
      setEditError(e.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setEditSubmitting(false);
    }
  };

  const toggleSuspend = async (id: string) => {
    try {
      const result = await request(`${API}/tenants/${id}/suspend`, { method: 'PATCH' });
      showSnack(result.message);
      loadData(true);
    } catch (e: any) {
      showSnack(e.message, 'error');
    }
  };

  const openDelete = (tenant: any) => {
    setDeleteTenant(tenant);
    setDeleteConfirmText('');
    setDeleteOpen(true);
  };

  const handleDelete = async () => {
    if (!deleteTenant || deleteConfirmText !== deleteTenant.name) return;
    setDeleting(true);
    try {
      const result = await request(`${API}/tenants/${deleteTenant.id}`, { method: 'DELETE' });
      showSnack(result.message);
      setDeleteOpen(false);
      setDeleteTenant(null);
      setDeleteConfirmText('');
      loadData(true);
    } catch (e: any) {
      showSnack(e.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const geoFields = (
    values: { latitude: string; longitude: string; attendanceRadius: string },
    onChange: (k: string, v: string) => void
  ) => (
    <>
      <Divider textAlign="left" sx={{ mt: 0.5 }}>
        <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <MapPin size={12} /> LOCATION-BASED ATTENDANCE (GEOFENCING)
        </Typography>
      </Divider>
      <Typography variant="caption" color="text.secondary" sx={{ mt: -1 }}>
        Set the GPS coordinates and radius used for employee check-in validation.
      </Typography>
      <Box sx={{ display: 'flex', gap: 2 }}>
        <TextField
          label="Latitude"
          fullWidth
          value={values.latitude}
          onChange={e => onChange('latitude', e.target.value)}
          size="small"
          placeholder="e.g. 35.5466"
          type="number"
          inputProps={{ step: 'any' }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Navigation size={14} color="#9CA3AF" /></InputAdornment> }}
        />
        <TextField
          label="Longitude"
          fullWidth
          value={values.longitude}
          onChange={e => onChange('longitude', e.target.value)}
          size="small"
          placeholder="e.g. 45.9821"
          type="number"
          inputProps={{ step: 'any' }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Navigation size={14} color="#9CA3AF" /></InputAdornment> }}
        />
      </Box>
      <TextField
        label="Attendance Radius (meters)"
        fullWidth
        value={values.attendanceRadius}
        onChange={e => onChange('attendanceRadius', e.target.value)}
        size="small"
        type="number"
        inputProps={{ min: 10 }}
        helperText="Employees must be within this radius to clock in. Default: 100 m"
        InputProps={{ startAdornment: <InputAdornment position="start"><MapPin size={14} color="#9CA3AF" /></InputAdornment> }}
      />
    </>
  );

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 1200, mx: 'auto' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 4, flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 0.5 }}>
            <Shield size={24} color="#EF4444" />
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#111827' }}>
              Super Admin Control Panel
            </Typography>
          </Box>
          <Typography variant="body2" color="text.secondary">
            Platform-wide tenant management and monitoring
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button
            variant="outlined"
            startIcon={<LayoutDashboard size={16} />}
            onClick={() => navigate('/')}
            sx={{
              borderRadius: 2,
              borderColor: '#10B981',
              color: '#10B981',
              '&:hover': { borderColor: '#059669', bgcolor: 'rgba(16,185,129,0.06)' },
              fontFamily: 'Vazirmatn, sans-serif',
            }}
          >
            بچۆ بۆ داشبۆردی کڕیار
          </Button>
          <Button variant="outlined" startIcon={<RefreshCw size={16} />} onClick={loadData} sx={{ borderRadius: 2 }}>
            Refresh
          </Button>
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setCreateOpen(true)}
            sx={{ borderRadius: 2, bgcolor: '#111827', '&:hover': { bgcolor: '#1F2937' } }}>
            New Tenant
          </Button>
        </Box>
      </Box>

      <Grid container spacing={3} sx={{ mb: 4 }}>
        {[
          { label: 'Total Tenants', value: stats?.tenantCount, icon: Building2, color: '#3B82F6' },
          { label: 'Active', value: stats?.activeCount, icon: Globe, color: '#10B981' },
          { label: 'Suspended', value: stats?.suspendedCount, icon: PauseCircle, color: '#EF4444' },
          { label: 'Total Employees', value: stats?.employeeCount, icon: Users, color: '#8B5CF6' },
        ].map((s, i) => (
          <Grid key={i} size={{ xs: 6, md: 3 }}>
            <Card sx={{ borderRadius: 3, border: '1px solid #E5E7EB' }}>
              <CardContent sx={{ p: 3 }}>
                {loading ? <Skeleton width={60} height={40} /> : (
                  <>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                      <Box sx={{ p: 1, borderRadius: 2, bgcolor: `${s.color}14` }}>
                        <s.icon size={18} color={s.color} />
                      </Box>
                    </Box>
                    <Typography variant="h4" sx={{ fontWeight: 800, color: '#111827' }}>{s.value ?? '—'}</Typography>
                    <Typography variant="caption" color="text.secondary" fontWeight={600}>{s.label}</Typography>
                  </>
                )}
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>All Tenants</Typography>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} variant="rounded" height={80} sx={{ borderRadius: 3 }} />)
        ) : tenants.length === 0 ? (
          <Typography color="text.secondary" textAlign="center" py={4}>No tenants registered yet.</Typography>
        ) : (
          tenants.map(t => (
            <Card key={t.id} sx={{ borderRadius: 3, border: '1px solid #E5E7EB', '&:hover': { boxShadow: '0 2px 8px rgba(0,0,0,0.06)' } }}>
              <CardContent sx={{ p: 3, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flex: 1, minWidth: 0 }}>
                  <Box sx={{
                    width: 44, height: 44, borderRadius: 3, flexShrink: 0,
                    bgcolor: t.primaryColor || '#111827',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Building2 size={20} color="#fff" />
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                      <Typography sx={{ fontWeight: 700, fontSize: 15, color: '#111827' }}>{t.name}</Typography>
                      <Chip
                        label={t.isActive ? 'Active' : 'Suspended'}
                        size="small"
                        sx={{
                          height: 22, fontSize: 11, fontWeight: 700,
                          bgcolor: t.isActive ? '#DCFCE7' : '#FEE2E2',
                          color: t.isActive ? '#166534' : '#991B1B',
                        }}
                      />
                      {t.latitude != null && t.longitude != null && (
                        <Chip
                          icon={<MapPin size={10} />}
                          label={`${Number(t.latitude).toFixed(4)}, ${Number(t.longitude).toFixed(4)} · ${t.attendanceRadius ?? 100}m`}
                          size="small"
                          sx={{ height: 22, fontSize: 10, fontWeight: 600, bgcolor: '#EFF6FF', color: '#1D4ED8' }}
                        />
                      )}
                    </Box>
                    <Typography variant="caption" color="text.secondary">
                      {t.slug}{t.industry ? ` · ${t.industry}` : ''} · {t.counts?.employees ?? 0} employees · {t.counts?.departments ?? 0} depts · {t.counts?.roles ?? 0} roles
                    </Typography>
                  </Box>
                </Box>
                <Box sx={{ display: 'flex', gap: 0.5, flexShrink: 0 }}>
                  <Tooltip title="Edit tenant">
                    <IconButton
                      size="small"
                      onClick={() => openEdit(t)}
                      sx={{ color: '#3B82F6', '&:hover': { bgcolor: '#EFF6FF' } }}
                    >
                      <Pencil size={16} />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={t.isActive ? 'Suspend tenant' : 'Reactivate tenant'}>
                    <IconButton
                      size="small"
                      onClick={() => toggleSuspend(t.id)}
                      sx={{
                        color: t.isActive ? '#F59E0B' : '#10B981',
                        '&:hover': { bgcolor: t.isActive ? '#FEF3C7' : '#DCFCE7' },
                      }}
                    >
                      {t.isActive ? <PauseCircle size={18} /> : <PlayCircle size={18} />}
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Permanently delete tenant">
                    <IconButton
                      size="small"
                      onClick={() => openDelete(t)}
                      sx={{ color: '#EF4444', '&:hover': { bgcolor: '#FEE2E2' } }}
                    >
                      <Trash2 size={16} />
                    </IconButton>
                  </Tooltip>
                </Box>
              </CardContent>
            </Card>
          ))
        )}
      </Box>

      {/* ── Create Tenant Modal ──────────────────────────────────────────────── */}
      <Dialog open={createOpen} onClose={() => { setCreateOpen(false); setCreateError(null); }} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontWeight: 700, pb: 1 }}>Register New Tenant</DialogTitle>
        <DialogContent>
          {createError && (
            <Alert severity="error" onClose={() => setCreateError(null)} sx={{ mb: 2, mt: 1, borderRadius: 2 }}>
              {createError}
            </Alert>
          )}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pt: 1 }}>
            <Divider textAlign="left"><Typography variant="caption" fontWeight={700} color="text.secondary">ORGANISATION</Typography></Divider>
            <TextField label="Organisation Name *" fullWidth value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} size="small" />
            <TextField label="Slug (subdomain) *" fullWidth value={form.slug} onChange={e => setForm(f => ({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))} size="small" helperText="e.g. acme → acme.kalar-hr.com" />
            <TextField label="Industry" select fullWidth value={form.industry} onChange={e => setForm(f => ({ ...f, industry: e.target.value }))} size="small">
              <MenuItem value="">General (default roles)</MenuItem>
              {industries.map(ind => (
                <MenuItem key={ind.value} value={ind.value}>
                  {ind.label} — extra roles: {ind.extraRoles.join(', ')}
                </MenuItem>
              ))}
            </TextField>
            <Box sx={{ display: 'flex', gap: 2 }}>
              <TextField label="Primary Color" fullWidth value={form.primaryColor} onChange={e => setForm(f => ({ ...f, primaryColor: e.target.value }))} size="small" type="color" />
              <TextField label="Accent Color" fullWidth value={form.accentColor} onChange={e => setForm(f => ({ ...f, accentColor: e.target.value }))} size="small" type="color" />
            </Box>

            {geoFields(form, (k, v) => setForm(f => ({ ...f, [k]: v })))}

            <Divider textAlign="left"><Typography variant="caption" fontWeight={700} color="text.secondary">ADMIN ACCOUNT</Typography></Divider>
            <Box sx={{ display: 'flex', gap: 2 }}>
              <TextField label="First Name *" fullWidth value={form.adminFirstName} onChange={e => setForm(f => ({ ...f, adminFirstName: e.target.value }))} size="small" />
              <TextField label="Last Name *" fullWidth value={form.adminLastName} onChange={e => setForm(f => ({ ...f, adminLastName: e.target.value }))} size="small" />
            </Box>
            <TextField label="Admin Email *" fullWidth value={form.adminEmail} onChange={e => setForm(f => ({ ...f, adminEmail: e.target.value }))} size="small" />
            <TextField label="Admin Password *" fullWidth type="password" value={form.adminPassword} onChange={e => setForm(f => ({ ...f, adminPassword: e.target.value }))} size="small" />
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 3, pt: 1 }}>
          <Button onClick={() => { setCreateOpen(false); setCreateError(null); }} sx={{ borderRadius: 2, color: '#6B7280' }}>Cancel</Button>
          <Button variant="contained" onClick={handleCreate} disabled={submitting}
            sx={{ borderRadius: 2, bgcolor: '#111827', '&:hover': { bgcolor: '#1F2937' } }}>
            {submitting ? 'Creating...' : 'Create Tenant'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Edit Tenant Modal ────────────────────────────────────────────────── */}
      <Dialog open={editOpen} onClose={() => { setEditOpen(false); setEditError(null); }} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontWeight: 700, pb: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Pencil size={18} color="#3B82F6" />
          Edit Tenant — {editTenant?.name}
        </DialogTitle>
        <DialogContent>
          {editError && (
            <Alert severity="error" onClose={() => setEditError(null)} sx={{ mb: 2, mt: 1, borderRadius: 2 }}>
              {editError}
            </Alert>
          )}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pt: 1 }}>
            <Divider textAlign="left"><Typography variant="caption" fontWeight={700} color="text.secondary">ORGANISATION</Typography></Divider>
            <TextField
              label="Organisation Name *"
              fullWidth
              value={editForm.name}
              onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
              size="small"
            />
            <TextField
              label="Slug (subdomain)"
              fullWidth
              value={editForm.slug}
              onChange={e => setEditForm(f => ({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))}
              size="small"
              helperText="Changing this will affect the tenant's login URL"
            />
            <TextField
              label="Industry"
              select
              fullWidth
              value={editForm.industry}
              onChange={e => setEditForm(f => ({ ...f, industry: e.target.value }))}
              size="small"
            >
              <MenuItem value="">General</MenuItem>
              {industries.map(ind => (
                <MenuItem key={ind.value} value={ind.value}>{ind.label}</MenuItem>
              ))}
            </TextField>
            <Box sx={{ display: 'flex', gap: 2 }}>
              <TextField
                label="Primary Color"
                fullWidth
                value={editForm.primaryColor}
                onChange={e => setEditForm(f => ({ ...f, primaryColor: e.target.value }))}
                size="small"
                type="color"
              />
              <TextField
                label="Accent Color"
                fullWidth
                value={editForm.accentColor}
                onChange={e => setEditForm(f => ({ ...f, accentColor: e.target.value }))}
                size="small"
                type="color"
              />
            </Box>

            {geoFields(editForm, (k, v) => setEditForm(f => ({ ...f, [k]: v })))}

            <Divider textAlign="left" sx={{ mt: 0.5 }}>
              <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <LayoutGrid size={12} /> دەستپێگەیشتن بە مۆدیوولەکان
              </Typography>
            </Divider>
            <Typography variant="caption" color="text.secondary" sx={{ mt: -1, fontFamily: 'Vazirmatn, sans-serif', direction: 'rtl', display: 'block' }}>
              هەر مۆدیوولێک بەتەنها بۆ کارمەندی ئەم ئۆرگانیزەیشنە دەرباز دەبێت. داشبۆرد پێویستە و ناتوانرێت جێبهێڵرێت.
            </Typography>

            {MODULE_GROUPS.map(({ group, modules }) => (
              <Box key={group}>
                <Typography
                  variant="caption"
                  sx={{
                    display: 'block',
                    fontWeight: 700,
                    color: '#6B7280',
                    fontSize: '0.7rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    mt: 1.5,
                    mb: 0.75,
                    px: 0.5,
                    fontFamily: 'Vazirmatn, sans-serif',
                    direction: 'rtl',
                  }}
                >
                  {group}
                </Typography>
                <FormGroup>
                  <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.25 }}>
                    {modules.map(mod => {
                      const isCore = mod.core === true;
                      const checked = editForm.enabledFeatures.includes(mod.key);
                      return (
                        <FormControlLabel
                          key={mod.key}
                          control={
                            <Checkbox
                              size="small"
                              checked={checked}
                              disabled={isCore}
                              onChange={e => {
                                setEditForm(f => ({
                                  ...f,
                                  enabledFeatures: e.target.checked
                                    ? [...f.enabledFeatures, mod.key]
                                    : f.enabledFeatures.filter(k => k !== mod.key),
                                }));
                              }}
                              sx={{
                                color: '#9CA3AF',
                                '&.Mui-checked': { color: '#3B82F6' },
                                '&.Mui-disabled': { color: '#D1D5DB' },
                                py: 0.25,
                              }}
                            />
                          }
                          label={
                            <Box sx={{ fontFamily: 'Vazirmatn, sans-serif', direction: 'rtl' }}>
                              <Typography variant="caption" fontWeight={700} sx={{ display: 'block', lineHeight: 1.3, color: isCore ? '#9CA3AF' : '#111827', fontSize: '0.78rem' }}>
                                {mod.label}{isCore ? ' ✦' : ''}
                              </Typography>
                              <Typography variant="caption" sx={{ fontSize: '0.65rem', color: '#9CA3AF', lineHeight: 1.2 }}>
                                {mod.description}
                              </Typography>
                            </Box>
                          }
                          sx={{ alignItems: 'flex-start', m: 0, p: '4px 6px', borderRadius: 1, '&:hover': { bgcolor: isCore ? 'transparent' : '#F0F9FF' } }}
                        />
                      );
                    })}
                  </Box>
                </FormGroup>
              </Box>
            ))}

            <Divider textAlign="left"><Typography variant="caption" fontWeight={700} color="text.secondary">ADMIN ACCOUNT</Typography></Divider>
            <TextField
              label="Admin Email"
              fullWidth
              value={editForm.adminEmail}
              onChange={e => setEditForm(f => ({ ...f, adminEmail: e.target.value }))}
              size="small"
              type="email"
              helperText="Current login email for this tenant's administrator"
            />
            <TextField
              label="New Password"
              fullWidth
              value={editForm.adminPassword}
              onChange={e => setEditForm(f => ({ ...f, adminPassword: e.target.value }))}
              size="small"
              type="password"
              helperText="Leave blank to keep the current password unchanged"
            />
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 3, pt: 1 }}>
          <Button onClick={() => { setEditOpen(false); setEditError(null); }} sx={{ borderRadius: 2, color: '#6B7280' }}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleEdit}
            disabled={editSubmitting || !editForm.name}
            startIcon={<Pencil size={14} />}
            sx={{ borderRadius: 2, bgcolor: '#3B82F6', '&:hover': { bgcolor: '#2563EB' } }}
          >
            {editSubmitting ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Delete Tenant Confirmation Modal ────────────────────────────────── */}
      <Dialog
        open={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ pb: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Box sx={{ p: 1, borderRadius: 2, bgcolor: '#FEE2E2', display: 'flex' }}>
              <AlertTriangle size={20} color="#EF4444" />
            </Box>
            <Typography fontWeight={700} fontSize={16} color="#111827">
              Delete Tenant Permanently
            </Typography>
          </Box>
        </DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 0.5 }}>
            <Alert severity="error" icon={false} sx={{ borderRadius: 2, fontSize: 13 }}>
              This action <strong>cannot be undone</strong>. It will permanently delete the
              &nbsp;<strong>{deleteTenant?.name}</strong>&nbsp;tenant and
              <strong> all its data</strong> — employees, attendance records, payroll, leaves, and more.
            </Alert>
            <Typography variant="body2" color="text.secondary">
              To confirm, type the tenant name exactly as shown below:
            </Typography>
            <Box sx={{ px: 2, py: 1, bgcolor: '#F3F4F6', borderRadius: 2, fontFamily: 'monospace', fontWeight: 700, fontSize: 14, color: '#111827', textAlign: 'center' }}>
              {deleteTenant?.name}
            </Box>
            <TextField
              fullWidth
              size="small"
              placeholder={`Type "${deleteTenant?.name}" to confirm`}
              value={deleteConfirmText}
              onChange={e => setDeleteConfirmText(e.target.value)}
              autoComplete="off"
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: 2,
                  '&.Mui-focused fieldset': { borderColor: '#EF4444' },
                },
              }}
            />
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2.5, pt: 1, gap: 1 }}>
          <Button
            onClick={() => setDeleteOpen(false)}
            disabled={deleting}
            sx={{ borderRadius: 2, color: '#6B7280', flex: 1 }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleDelete}
            disabled={deleting || deleteConfirmText !== deleteTenant?.name}
            startIcon={<Trash2 size={14} />}
            sx={{
              borderRadius: 2, flex: 1,
              bgcolor: '#EF4444',
              '&:hover': { bgcolor: '#DC2626' },
              '&.Mui-disabled': { bgcolor: '#FCA5A5', color: '#fff' },
            }}
          >
            {deleting ? 'Deleting…' : 'Confirm Delete'}
          </Button>
        </DialogActions>
      </Dialog>

    </Box>
  );
}
