import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Grid, Card, CardContent, Button, Chip, LinearProgress,
  IconButton, Dialog, DialogTitle, DialogContent, DialogActions, TextField,
  Skeleton, Tooltip, MenuItem, Avatar, Divider, Alert
} from '@mui/material';
import { Building2, Users, Plus, Briefcase, BarChart3, Layers, Cog, X, Trash2, RefreshCw, Crown, Mail } from 'lucide-react';
import { motion } from 'motion/react';
import { departmentsApi, employeesApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { toast } from '../lib/toast';

interface DeptEmployee {
  id: string;
  firstName: string;
  lastName: string;
  jobTitle: string;
  role: string | { id: string; name: string };
  avatar: string | null;
  email: string;
  status: string;
}

function getRoleName(role: DeptEmployee['role']): string {
  if (!role) return '';
  if (typeof role === 'string') return role;
  return role.name ?? '';
}

interface Department {
  id: string;
  name: string;
  code: string;
  headId: string | null;
  _count: { employees: number };
  employees?: DeptEmployee[];
  createdAt: string;
}

const DEPT_STYLES: Record<string, { color: string; icon: React.ReactNode }> = {
  // Kurdish names
  'بەشی کارگێڕی':      { color: '#64748b', icon: <Building2 size={24} /> },
  'بەشی تەکنەلۆجیا':   { color: '#06b6d4', icon: <Layers size={24} /> },
  'بەشی دارایی':       { color: '#10b981', icon: <BarChart3 size={24} /> },
  'بەشی کارمەندی':     { color: '#8b5cf6', icon: <Users size={24} /> },
  'بەشی کارگەیی':      { color: '#f59e0b', icon: <Cog size={24} /> },
  'بەشی فرۆشتن':       { color: '#ef4444', icon: <Briefcase size={24} /> },
  'بەشی مارکەتینگ':    { color: '#ec4899', icon: <Briefcase size={24} /> },
  'بەشی هەڵگرتن':      { color: '#f97316', icon: <Users size={24} /> },
  // English fallbacks (codes / legacy)
  Administration: { color: '#64748b', icon: <Building2 size={24} /> },
  ADMIN:          { color: '#64748b', icon: <Building2 size={24} /> },
  HR:             { color: '#8b5cf6', icon: <Users size={24} /> },
  Finance:        { color: '#10b981', icon: <BarChart3 size={24} /> },
  Operations:     { color: '#f59e0b', icon: <Cog size={24} /> },
  Engineering:    { color: '#06b6d4', icon: <Layers size={24} /> },
  Sales:          { color: '#ef4444', icon: <Briefcase size={24} /> },
  Marketing:      { color: '#ec4899', icon: <Briefcase size={24} /> },
};

function getDeptStyle(name: string, code: string) {
  return (
    DEPT_STYLES[name] ||
    DEPT_STYLES[code] ||
    { color: '#2b7cee', icon: <Building2 size={24} /> }
  );
}

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'بەڕێوەبەری سیستەم',
  HR_MANAGER: 'بەڕێوەبەری HR',
  DEPT_HEAD: 'سەرۆکی بەش',
  STAFF: 'ستاف',
};

function getInitials(first: string, last: string) {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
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
  const confirm = useConfirm();
  const [detailDept, setDetailDept] = useState<Department | null>(null);

  const fetchDepartments = useCallback(async () => {
    setLoading(true);
    try {
      const data = await departmentsApi.getAll();
      setDepartments(data);
    } catch (err: any) {
      toast.error(err.message || undefined);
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
      toast.success();
      handleClose();
      await fetchDepartments();
    } catch (err: any) {
      setFormError(err.message || 'Failed to create department. Code or name may already exist.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (dept: Department) => {
    const ok = await confirm();
    if (!ok) return;
    setDeleting(dept.id);
    try {
      await departmentsApi.delete(dept.id);
      toast.deleted();
      setDepartments(prev => prev.filter(d => d.id !== dept.id));
    } catch (err: any) {
      toast.error(err.message || undefined);
    } finally {
      setDeleting(null);
    }
  };

  const openDetails = (dept: Department) => {
    setDetailDept(dept);
  };

  const headEmployee = detailDept?.employees?.find(e => e.id === detailDept.headId);
  const staffMembers = detailDept?.employees?.filter(e => e.id !== detailDept.headId) ?? [];

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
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
          ? Array.from({ length: 8 }).map((_, i) => (
              <Grid size={{ xs: 12, sm: 6, lg: 4, xl: 3 }} key={i}>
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
                <Grid size={{ xs: 12, sm: 6, lg: 4, xl: 3 }} key={dept.id}>
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: index * 0.07 }}
                    style={{ height: '100%' }}
                  >
                    <Card
                      onClick={() => openDetails(dept)}
                      sx={{
                        height: '100%',
                        position: 'relative',
                        cursor: 'pointer',
                        opacity: isDeleting ? 0.5 : 1,
                        transition: 'all 0.3s',
                        '&:hover': {
                          boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)',
                          transform: 'translateY(-4px)',
                        }
                      }}
                    >
                      <CardContent sx={{ p: 3 }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3 }}>
                          <Box sx={{ p: 1.5, bgcolor: `${color}15`, color, borderRadius: 3 }}>
                            {icon}
                          </Box>
                          <Tooltip title={t('deleteDepartment')}>
                            <IconButton
                              size="small"
                              onClick={(e) => { e.stopPropagation(); handleDelete(dept); }}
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
                          <Typography variant="caption" color="text.secondary">{t('departmentCode')}</Typography>
                        </Box>

                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
                          <Users size={16} color="#64748b" />
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>
                            {staffCount}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            {t('staff')}
                          </Typography>
                        </Box>

                        <Box>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                            <Typography variant="caption" sx={{ fontWeight: 600 }}>{t('staffCapacity')}</Typography>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: staffCount > 40 ? 'error.main' : 'primary.main' }}>
                              {staffCount} {t('staff')}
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
                          {new Date(dept.createdAt).toLocaleDateString('ku', { day: 'numeric', month: 'long', year: 'numeric' })}
                        </Typography>
                        <Button
                          variant="text" size="small" sx={{ fontWeight: 700 }}
                          onClick={(e) => { e.stopPropagation(); openDetails(dept); }}
                        >
                          {t('viewDetails')}
                        </Button>
                      </Box>
                    </Card>
                  </motion.div>
                </Grid>
              );
            })}
      </Grid>

      {!loading && departments.length === 0 && (
        <>
          {/* Kurdish dummy preview cards shown when no real data */}
          {[
            { name: 'بەشی کارگێڕی',    code: 'ADMIN',  count: 12 },
            { name: 'بەشی تەکنەلۆجیا', code: 'TECH',   count: 8  },
            { name: 'بەشی دارایی',      code: 'FIN',    count: 6  },
            { name: 'بەشی کارمەندی',    code: 'HR',     count: 5  },
          ].map((d, i) => {
            const { color, icon } = getDeptStyle(d.name, d.code);
            return (
              <Grid size={{ xs: 12, sm: 6, lg: 4, xl: 3 }} key={d.code}>
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: i * 0.07 }} style={{ height: '100%' }}>
                  <Card sx={{ height: '100%', opacity: 0.55, pointerEvents: 'none', border: '1.5px dashed #E5E7EB' }}>
                    <CardContent sx={{ p: 3 }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3 }}>
                        <Box sx={{ p: 1.5, bgcolor: `${color}15`, color, borderRadius: 3 }}>{icon}</Box>
                      </Box>
                      <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>{d.name}</Typography>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
                        <Chip label={d.code} size="small" sx={{ fontWeight: 700, fontSize: '0.7rem', bgcolor: `${color}15`, color }} />
                        <Typography variant="caption" color="text.secondary">{t('departmentCode')}</Typography>
                      </Box>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
                        <Users size={16} color="#64748b" />
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>{d.count}</Typography>
                        <Typography variant="body2" color="text.secondary">{t('staff')}</Typography>
                      </Box>
                      <LinearProgress variant="determinate" value={(d.count / 60) * 100}
                        sx={{ height: 6, borderRadius: 3, bgcolor: 'grey.100', '& .MuiLinearProgress-bar': { bgcolor: color } }} />
                    </CardContent>
                  </Card>
                </motion.div>
              </Grid>
            );
          })}
          <Grid size={12}>
            <Box sx={{ textAlign: 'center', py: 6 }}>
              <Building2 size={40} color="#cbd5e1" />
              <Typography variant="h6" color="text.secondary" sx={{ mt: 2, fontWeight: 600 }}>{t('noDataAvailable')}</Typography>
              <Typography variant="body2" color="text.disabled" sx={{ mb: 3 }}>{t('addDepartmentPrompt')}</Typography>
              <Button variant="contained" startIcon={<Plus size={18} />} onClick={handleOpen}>{t('addDepartment')}</Button>
            </Box>
          </Grid>
        </>
      )}

      {/* ── Department Details Modal ─────────────────────── */}
      <Dialog
        open={Boolean(detailDept)}
        onClose={() => setDetailDept(null)}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3,
            maxHeight: '85vh',
          }
        }}
      >
        {detailDept && (() => {
          const { color, icon } = getDeptStyle(detailDept.name, detailDept.code);
          const staffCount = detailDept._count?.employees ?? 0;
          return (
            <>
              <DialogTitle sx={{ p: 0 }}>
                <Box sx={{
                  p: 3,
                  pb: 2.5,
                  background: `linear-gradient(135deg, ${color}08 0%, ${color}04 100%)`,
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <Box sx={{
                        p: 1.5,
                        bgcolor: `${color}15`,
                        color,
                        borderRadius: 3,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                        {icon}
                      </Box>
                      <Box>
                        <Typography variant="h5" sx={{ fontWeight: 800, lineHeight: 1.2 }}>{detailDept.name}</Typography>
                        <Chip
                          label={detailDept.code}
                          size="small"
                          sx={{ mt: 0.5, fontWeight: 700, fontSize: '0.7rem', bgcolor: `${color}15`, color }}
                        />
                      </Box>
                    </Box>
                    <IconButton size="small" onClick={() => setDetailDept(null)} sx={{ mt: -0.5 }}>
                      <X size={20} />
                    </IconButton>
                  </Box>

                  <Box sx={{ display: 'flex', gap: 3 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                      <Users size={15} color="#64748b" />
                      <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                        {staffCount} {t('staff')}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                        {t('joiningDate')}: {new Date(detailDept.createdAt).toLocaleDateString('ku', { day: 'numeric', month: 'long', year: 'numeric' })}
                      </Typography>
                    </Box>
                  </Box>
                </Box>
              </DialogTitle>

              <DialogContent sx={{ p: 0 }}>
                {headEmployee && (
                  <Box sx={{ px: 3, pt: 2.5, pb: 2 }}>
                    <Typography variant="caption" sx={{
                      fontWeight: 700,
                      color: '#92400e',
                      textTransform: 'uppercase',
                      letterSpacing: 0.5,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.75,
                      mb: 1.5,
                    }}>
                      <Crown size={14} />
                      {t('departmentHead')}
                    </Typography>
                    <Box sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 2,
                      p: 2,
                      bgcolor: '#fffbeb',
                      border: '1px solid #fef3c7',
                      borderRadius: 2.5,
                    }}>
                      <Avatar
                        src={headEmployee.avatar || undefined}
                        sx={{
                          width: 48,
                          height: 48,
                          bgcolor: `${color}20`,
                          color,
                          fontWeight: 700,
                          fontSize: '1rem',
                          border: `2px solid ${color}30`,
                        }}
                      >
                        {getInitials(headEmployee.firstName, headEmployee.lastName)}
                      </Avatar>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body1" sx={{ fontWeight: 700 }}>
                          {headEmployee.firstName} {headEmployee.lastName}
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
                          {headEmployee.jobTitle}
                        </Typography>
                      </Box>
                      <Chip
                        label={t('departmentHead')}
                        size="small"
                        sx={{
                          fontWeight: 700,
                          fontSize: '0.65rem',
                          bgcolor: '#fef3c7',
                          color: '#92400e',
                          border: '1px solid #fde68a',
                        }}
                      />
                    </Box>
                  </Box>
                )}

                <Box sx={{ px: 3, pt: headEmployee ? 0.5 : 2.5, pb: 1 }}>
                  <Typography variant="caption" sx={{
                    fontWeight: 700,
                    color: 'text.secondary',
                    textTransform: 'uppercase',
                    letterSpacing: 0.5,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.75,
                    mb: 1.5,
                  }}>
                    <Users size={14} />
                    {t('employeeList')} ({staffMembers.length})
                  </Typography>

                  {staffMembers.length === 0 && !headEmployee && (
                    <Box sx={{ textAlign: 'center', py: 4 }}>
                      <Users size={32} color="#cbd5e1" />
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, fontWeight: 500 }}>
                        {t('noDataAvailable')}
                      </Typography>
                    </Box>
                  )}

                  <Box sx={{
                    maxHeight: 320,
                    overflowY: 'auto',
                    '&::-webkit-scrollbar': { width: 4 },
                    '&::-webkit-scrollbar-thumb': { bgcolor: '#e2e8f0', borderRadius: 2 },
                  }}>
                    {staffMembers.map((emp, idx) => (
                      <Box key={emp.id}>
                        <Box sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 2,
                          py: 1.5,
                          px: 1,
                          borderRadius: 2,
                          transition: 'background 0.15s',
                          '&:hover': { bgcolor: '#f8fafc' },
                        }}>
                          <Avatar
                            src={emp.avatar || undefined}
                            sx={{
                              width: 40,
                              height: 40,
                              bgcolor: '#f1f5f9',
                              color: '#64748b',
                              fontWeight: 700,
                              fontSize: '0.85rem',
                            }}
                          >
                            {getInitials(emp.firstName, emp.lastName)}
                          </Avatar>
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant="body2" sx={{ fontWeight: 700 }}>
                              {emp.firstName} {emp.lastName}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 500 }}>
                              {emp.jobTitle}
                            </Typography>
                          </Box>
                          <Chip
                            label={ROLE_LABELS[getRoleName(emp.role)] || getRoleName(emp.role)}
                            size="small"
                            sx={{
                              fontWeight: 600,
                              fontSize: '0.6rem',
                              height: 22,
                              bgcolor: getRoleName(emp.role) === 'DEPT_HEAD' ? '#ede9fe' : '#f1f5f9',
                              color: getRoleName(emp.role) === 'DEPT_HEAD' ? '#6d28d9' : '#475569',
                            }}
                          />
                        </Box>
                        {idx < staffMembers.length - 1 && (
                          <Divider sx={{ mx: 1 }} />
                        )}
                      </Box>
                    ))}
                  </Box>
                </Box>
              </DialogContent>

              <DialogActions sx={{ p: 2.5, borderTop: '1px solid', borderColor: 'divider' }}>
                <Button
                  onClick={() => setDetailDept(null)}
                  variant="contained"
                  fullWidth
                  sx={{ py: 1.2, fontWeight: 700 }}
                >
                  {t('close')}
                </Button>
              </DialogActions>
            </>
          );
        })()}
      </Dialog>

    </Box>
  );
}