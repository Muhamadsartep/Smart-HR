import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Grid, Card, CardContent, Button, Chip, LinearProgress,
  IconButton, Dialog, DialogTitle, DialogContent, DialogActions, TextField,
  Snackbar, Alert, Skeleton, Tooltip, MenuItem
} from '@mui/material';
import { Building2, Users, Plus, Stethoscope, Heart, Brain, Baby, Activity, X, Trash2, RefreshCw } from 'lucide-react';
import { motion } from 'motion/react';
import { departmentsApi, employeesApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';

interface Department {
  id: string;
  name: string;
  code: string;
  headId: string | null;
  _count: { employees: number };
  createdAt: string;
}

const DEPT_STYLES: Record<string, { color: string; icon: React.ReactNode }> = {
  Cardiology:     { color: '#ef4444', icon: <Heart size={24} /> },
  Neurology:      { color: '#8b5cf6', icon: <Brain size={24} /> },
  NEURO:          { color: '#8b5cf6', icon: <Brain size={24} /> },
  Pediatrics:     { color: '#f59e0b', icon: <Baby size={24} /> },
  PEDS:           { color: '#f59e0b', icon: <Baby size={24} /> },
  Emergency:      { color: '#ef4444', icon: <Activity size={24} /> },
  ER:             { color: '#ef4444', icon: <Activity size={24} /> },
  ICU:            { color: '#06b6d4', icon: <Activity size={24} /> },
  Surgery:        { color: '#10b981', icon: <Stethoscope size={24} /> },
  SURG:           { color: '#10b981', icon: <Stethoscope size={24} /> },
  Administration: { color: '#64748b', icon: <Building2 size={24} /> },
  ADMIN:          { color: '#64748b', icon: <Building2 size={24} /> },
  Pathology:      { color: '#a16207', icon: <Stethoscope size={24} /> },
  PATH:           { color: '#a16207', icon: <Stethoscope size={24} /> },
};

function getDeptStyle(name: string, code: string) {
  return (
    DEPT_STYLES[name] ||
    DEPT_STYLES[code] ||
    { color: '#2b7cee', icon: <Building2 size={24} /> }
  );
}

const EMPTY_FORM = { name: '', code: '', headId: '' };

export default function Departments() {
  const { t } = useLanguage();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [employees, setEmployees] = useState<{ id: string; firstName: string; lastName: string; jobTitle: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' });
  const [detailDept, setDetailDept] = useState<Department | null>(null);

  const fetchDepartments = useCallback(async () => {
    setLoading(true);
    try {
      const data = await departmentsApi.getAll();
      setDepartments(data);
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'Failed to load departments', severity: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDepartments();
    employeesApi.getAll().then(data => setEmployees(data)).catch(() => {});
  }, [fetchDepartments]);

  const handleOpen = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setOpen(true);
  };

  const handleClose = () => {
    if (submitting) return;
    setOpen(false);
    setForm(EMPTY_FORM);
    setFormError('');
  };

  const handleAdd = async () => {
    if (!form.name.trim() || !form.code.trim()) {
      setFormError('Both Department Name and Code are required.');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      await departmentsApi.create({ name: form.name.trim(), code: form.code.trim().toUpperCase(), headId: form.headId || undefined });
      setSnackbar({ open: true, message: `Department "${form.name}" created successfully!`, severity: 'success' });
      handleClose();
      await fetchDepartments();
    } catch (err: any) {
      setFormError(err.message || 'Failed to create department. Code or name may already exist.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (dept: Department) => {
    if (!window.confirm(`Delete "${dept.name}"? This cannot be undone.`)) return;
    setDeleting(dept.id);
    try {
      await departmentsApi.delete(dept.id);
      setSnackbar({ open: true, message: `"${dept.name}" deleted.`, severity: 'success' });
      setDepartments(prev => prev.filter(d => d.id !== dept.id));
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'Failed to delete department.', severity: 'error' });
    } finally {
      setDeleting(null);
    }
  };

  return (
    <Box sx={{ p: 4 }}>
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>{t('departments')}</Typography>
          <Typography variant="body1" color="text.secondary">
            {loading ? '...' : `${departments.length} ${t('departments')}`}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Tooltip title={t('refresh')}>
            <IconButton onClick={fetchDepartments} disabled={loading} size="medium">
              <RefreshCw size={18} />
            </IconButton>
          </Tooltip>
          <Button
            variant="contained"
            startIcon={<Plus size={18} />}
            sx={{ px: 3, py: 1.2 }}
            onClick={handleOpen}
          >
            {t('addDepartment')}
          </Button>
        </Box>
      </Box>

      <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          {t('addDepartment')}
          <IconButton onClick={handleClose} size="small" disabled={submitting}><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Grid container spacing={2} sx={{ mt: 1 }}>
            <Grid size={12}>
              <TextField
                fullWidth
                label={t('departmentName')}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                disabled={submitting}
              />
            </Grid>
            <Grid size={12}>
              <TextField
                fullWidth
                label={t('departmentCode')}
                placeholder={t('deptCodePlaceholder')}
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                disabled={submitting}
                inputProps={{ maxLength: 10 }}
              />
            </Grid>
            <Grid size={12}>
              <TextField
                select
                fullWidth
                label={t('departmentHead')}
                value={form.headId}
                onChange={(e) => setForm({ ...form, headId: e.target.value })}
                disabled={submitting}
              >
                <MenuItem value="">— {t('noDataAvailable')} —</MenuItem>
                {employees.map(emp => (
                  <MenuItem key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName} — {emp.jobTitle}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            {formError && (
              <Grid size={12}>
                <Alert severity="error" sx={{ mt: 0 }}>{formError}</Alert>
              </Grid>
            )}
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 2.5 }}>
          <Button onClick={handleClose} sx={{ color: 'text.secondary' }} disabled={submitting}>{t('cancel')}</Button>
          <Button
            variant="contained"
            onClick={handleAdd}
            disabled={submitting || !form.name.trim() || !form.code.trim()}
          >
            {submitting ? '...' : t('addDepartment')}
          </Button>
        </DialogActions>
      </Dialog>

      <Grid container spacing={3}>
        {loading
          ? Array.from({ length: 6 }).map((_, i) => (
              <Grid size={{ xs: 12, md: 6, lg: 4 }} key={i}>
                <Card sx={{ height: '100%' }}>
                  <CardContent sx={{ p: 3 }}>
                    <Skeleton variant="rounded" width={48} height={48} sx={{ mb: 2 }} />
                    <Skeleton width="60%" height={28} sx={{ mb: 1 }} />
                    <Skeleton width="40%" height={20} sx={{ mb: 3 }} />
                    <Skeleton width="80%" height={20} />
                  </CardContent>
                </Card>
              </Grid>
            ))
          : departments.map((dept, index) => {
              const { color, icon } = getDeptStyle(dept.name, dept.code);
              const staffCount = dept._count?.employees ?? 0;
              const isDeleting = deleting === dept.id;

              return (
                <Grid size={{ xs: 12, md: 6, lg: 4 }} key={dept.id}>
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: index * 0.07 }}
                    style={{ height: '100%' }}
                  >
                    <Card sx={{
                      height: '100%',
                      position: 'relative',
                      opacity: isDeleting ? 0.5 : 1,
                      transition: 'opacity 0.2s',
                      '&:hover': {
                        boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)',
                        transform: 'translateY(-4px)',
                        transition: '0.3s'
                      }
                    }}>
                      <CardContent sx={{ p: 3 }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3 }}>
                          <Box sx={{ p: 1.5, bgcolor: `${color}15`, color, borderRadius: 3 }}>
                            {icon}
                          </Box>
                          <Tooltip title={t('deleteDepartment')}>
                            <IconButton
                              size="small"
                              onClick={() => handleDelete(dept)}
                              disabled={isDeleting}
                              sx={{ color: 'text.disabled', '&:hover': { color: 'error.main' } }}
                            >
                              <Trash2 size={18} />
                            </IconButton>
                          </Tooltip>
                        </Box>

                        <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>{dept.name}</Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
                          <Chip
                            label={dept.code}
                            size="small"
                            sx={{ fontWeight: 700, fontSize: '0.7rem', bgcolor: `${color}15`, color }}
                          />
                          <Typography variant="caption" color="text.secondary">Department Code</Typography>
                        </Box>

                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
                          <Users size={16} color="#64748b" />
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>
                            {staffCount}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            active staff member{staffCount !== 1 ? 's' : ''}
                          </Typography>
                        </Box>

                        <Box>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                            <Typography variant="caption" sx={{ fontWeight: 600 }}>Staff Capacity</Typography>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: staffCount > 40 ? 'error.main' : 'primary.main' }}>
                              {staffCount} staff
                            </Typography>
                          </Box>
                          <LinearProgress
                            variant="determinate"
                            value={Math.min(100, (staffCount / 60) * 100)}
                            sx={{
                              height: 6,
                              borderRadius: 3,
                              bgcolor: 'grey.100',
                              '& .MuiLinearProgress-bar': { bgcolor: staffCount > 40 ? 'error.main' : color }
                            }}
                          />
                        </Box>
                      </CardContent>

                      <Box sx={{ p: 2, borderTop: '1px solid', borderColor: 'divider', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Typography variant="caption" color="text.disabled">
                          Added {new Date(dept.createdAt).toLocaleDateString()}
                        </Typography>
                        <Button
                          variant="text" size="small" sx={{ fontWeight: 700 }}
                          onClick={() => setDetailDept(dept)}
                        >
                          View Details
                        </Button>
                      </Box>
                    </Card>
                  </motion.div>
                </Grid>
              );
            })}
      </Grid>

      {!loading && departments.length === 0 && (
        <Box sx={{ textAlign: 'center', py: 10 }}>
          <Building2 size={48} color="#cbd5e1" />
          <Typography variant="h6" color="text.secondary" sx={{ mt: 2, fontWeight: 600 }}>{t('noDataAvailable')}</Typography>
          <Typography variant="body2" color="text.disabled" sx={{ mb: 3 }}>{t('addDepartmentPrompt')}</Typography>
          <Button variant="contained" startIcon={<Plus size={18} />} onClick={handleOpen}>{t('addDepartment')}</Button>
        </Box>
      )}

      {/* ── Department Details Modal ─────────────────────── */}
      <Dialog
        open={Boolean(detailDept)}
        onClose={() => setDetailDept(null)}
        maxWidth="xs"
        fullWidth
      >
        {detailDept && (() => {
          const { color, icon } = getDeptStyle(detailDept.name, detailDept.code);
          const staffCount = detailDept._count?.employees ?? 0;
          return (
            <>
              <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700 }}>
                {t('departments')}
                <IconButton size="small" onClick={() => setDetailDept(null)}><X size={20} /></IconButton>
              </DialogTitle>
              <DialogContent dividers>
                <Box sx={{ textAlign: 'center', mb: 3 }}>
                  <Box sx={{ p: 2, bgcolor: `${color}18`, color, borderRadius: 3, display: 'inline-flex', mb: 2 }}>
                    {icon}
                  </Box>
                  <Typography variant="h5" fontWeight={800}>{detailDept.name}</Typography>
                  <Chip label={detailDept.code} size="small" sx={{ mt: 1, fontWeight: 700, bgcolor: `${color}15`, color }} />
                </Box>
                {[
                  { label: t('active') + ' ' + t('totalStaff'), value: staffCount },
                  { label: t('departmentCode'), value: detailDept.code },
                  { label: t('joiningDate'), value: new Date(detailDept.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) },
                ].map(row => (
                  <Box key={row.label} sx={{ display: 'flex', justifyContent: 'space-between', py: 1.5, borderBottom: '1px solid', borderColor: 'divider' }}>
                    <Typography variant="body2" color="text.secondary" fontWeight={600}>{row.label}</Typography>
                    <Typography variant="body2" fontWeight={700}>{row.value}</Typography>
                  </Box>
                ))}
              </DialogContent>
              <DialogActions sx={{ p: 2 }}>
                <Button onClick={() => setDetailDept(null)} variant="contained" fullWidth>{t('close')}</Button>
              </DialogActions>
            </>
          );
        })()}
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar.severity} variant="filled" sx={{ width: '100%', fontWeight: 600 }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
