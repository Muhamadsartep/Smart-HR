import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Card, CardContent, Grid, Button, Chip, TextField,
  Dialog, DialogTitle, DialogContent, DialogActions, Snackbar, Alert,
  Skeleton, IconButton, Tooltip, MenuItem, Divider
} from '@mui/material';
import {
  Building2, Users, Plus, Shield, PauseCircle, PlayCircle,
  RefreshCw, Globe, ChevronRight, BarChart3
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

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

export default function SuperAdminDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [tenants, setTenants] = useState<any[]>([]);
  const [industries, setIndustries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' });
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: '', slug: '', industry: '', primaryColor: '#111827', accentColor: '#3B82F6',
    adminEmail: '', adminPassword: '', adminFirstName: '', adminLastName: '',
  });

  const loadData = async () => {
    setLoading(true);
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
      setSnackbar({ open: true, message: e.message, severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const handleCreate = async () => {
    if (!form.name || !form.slug || !form.adminEmail || !form.adminPassword || !form.adminFirstName || !form.adminLastName) {
      setSnackbar({ open: true, message: 'All required fields must be filled', severity: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      await request(`${API}/tenants`, { method: 'POST', body: JSON.stringify(form) });
      setSnackbar({ open: true, message: 'Tenant created successfully!', severity: 'success' });
      setCreateOpen(false);
      setForm({ name: '', slug: '', industry: '', primaryColor: '#111827', accentColor: '#3B82F6', adminEmail: '', adminPassword: '', adminFirstName: '', adminLastName: '' });
      loadData();
    } catch (e: any) {
      setSnackbar({ open: true, message: e.message, severity: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleSuspend = async (id: string) => {
    try {
      const result = await request(`${API}/tenants/${id}/suspend`, { method: 'PATCH' });
      setSnackbar({ open: true, message: result.message, severity: 'success' });
      loadData();
    } catch (e: any) {
      setSnackbar({ open: true, message: e.message, severity: 'error' });
    }
  };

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
        <Box sx={{ display: 'flex', gap: 1 }}>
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
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Box sx={{
                    width: 44, height: 44, borderRadius: 3,
                    bgcolor: t.primaryColor || '#111827',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Building2 size={20} color="#fff" />
                  </Box>
                  <Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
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
                    </Box>
                    <Typography variant="caption" color="text.secondary">
                      {t.slug} {t.industry ? `· ${t.industry}` : ''} · {t.counts?.employees ?? 0} employees · {t.counts?.departments ?? 0} depts · {t.counts?.roles ?? 0} roles
                    </Typography>
                  </Box>
                </Box>
                <Box sx={{ display: 'flex', gap: 1 }}>
                  <Tooltip title={t.isActive ? 'Suspend tenant' : 'Reactivate tenant'}>
                    <IconButton
                      size="small"
                      onClick={() => toggleSuspend(t.id)}
                      sx={{
                        color: t.isActive ? '#EF4444' : '#10B981',
                        '&:hover': { bgcolor: t.isActive ? '#FEE2E2' : '#DCFCE7' },
                      }}
                    >
                      {t.isActive ? <PauseCircle size={18} /> : <PlayCircle size={18} />}
                    </IconButton>
                  </Tooltip>
                </Box>
              </CardContent>
            </Card>
          ))
        )}
      </Box>

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontWeight: 700, pb: 1 }}>Register New Tenant</DialogTitle>
        <DialogContent>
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
          <Button onClick={() => setCreateOpen(false)} sx={{ borderRadius: 2, color: '#6B7280' }}>Cancel</Button>
          <Button variant="contained" onClick={handleCreate} disabled={submitting}
            sx={{ borderRadius: 2, bgcolor: '#111827', '&:hover': { bgcolor: '#1F2937' } }}>
            {submitting ? 'Creating...' : 'Create Tenant'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={snackbar.open} autoHideDuration={4000} onClose={() => setSnackbar(s => ({ ...s, open: false }))} anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        <Alert severity={snackbar.severity} onClose={() => setSnackbar(s => ({ ...s, open: false }))} sx={{ borderRadius: 2, fontWeight: 600 }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
