import React, { useState, useEffect, useRef } from 'react';
import {
  Box, Typography, Button, Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, MenuItem, Select, FormControl, InputLabel, Chip, Avatar,
  IconButton, Tooltip, CircularProgress, Alert, Snackbar, Card, CardContent,
  Divider, Badge, InputAdornment, FormHelperText, LinearProgress,
} from '@mui/material';
import {
  Briefcase, Plus, X, Phone, Mail, FileText, Building2,
  ChevronRight, UserCheck, Clock, CheckCircle2, XCircle,
  Eye, Trash2, CalendarDays, Search, RefreshCw, Upload, Download,
} from 'lucide-react';
import { candidatesApi, departmentsApi } from '../services/api';
import { useThemeMode } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';

// ─────────────────────────────────────────────────
// Types & Constants
// ─────────────────────────────────────────────────
type CandidateStatus = 'APPLIED' | 'INTERVIEW' | 'PROBATION' | 'HIRED' | 'REJECTED';

interface Candidate {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  cvUrl?: string;
  cvFileName?: string;
  appliedDepartmentId: string;
  status: CandidateStatus;
  notes?: string;
  probationEndDate?: string;
  createdAt: string;
  department: { id: string; name: string };
}

const COLUMNS: { status: CandidateStatus; label: string; color: string; bg: string; icon: React.ReactNode }[] = [
  { status: 'APPLIED',   label: 'Applied',    color: '#60a5fa', bg: 'rgba(96,165,250,0.10)',  icon: <Briefcase size={16} /> },
  { status: 'INTERVIEW', label: 'Interview',  color: '#a78bfa', bg: 'rgba(167,139,250,0.10)', icon: <Clock size={16} /> },
  { status: 'PROBATION', label: 'Probation',  color: '#fbbf24', bg: 'rgba(251,191,36,0.10)',  icon: <CalendarDays size={16} /> },
  { status: 'HIRED',     label: 'Hired',      color: '#34d399', bg: 'rgba(52,211,153,0.10)',  icon: <CheckCircle2 size={16} /> },
  { status: 'REJECTED',  label: 'Rejected',   color: '#f87171', bg: 'rgba(248,113,113,0.10)', icon: <XCircle size={16} /> },
];

const PROBATION_DAYS = 21;

// ─────────────────────────────────────────────────
// Candidate Card
// ─────────────────────────────────────────────────
function CandidateCard({
  candidate, colColor, onAction, onDelete, onViewCV,
}: {
  candidate: Candidate;
  colColor: string;
  onAction: (id: string, status: CandidateStatus, extra?: any) => void;
  onDelete: (id: string) => void;
  onViewCV: (candidate: Candidate) => void;
}) {
  const { mode } = useThemeMode();
  const { t } = useLanguage();
  const initials = `${candidate.firstName[0]}${candidate.lastName[0]}`.toUpperCase();
  const days = Math.ceil((Date.now() - new Date(candidate.createdAt).getTime()) / 86400000);

  return (
    <Card sx={{
      mb: 1.5, borderRadius: 3, border: '1px solid',
      borderColor: mode === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)',
      bgcolor: mode === 'light' ? 'white' : 'rgba(30,41,59,0.8)',
      boxShadow: mode === 'light' ? '0 2px 8px rgba(0,0,0,0.06)' : '0 2px 8px rgba(0,0,0,0.3)',
      transition: 'transform 0.15s, box-shadow 0.15s',
      '&:hover': { transform: 'translateY(-2px)', boxShadow: mode === 'light' ? '0 6px 20px rgba(0,0,0,0.1)' : '0 6px 20px rgba(0,0,0,0.4)' },
      borderLeft: `3px solid ${colColor}`,
    }}>
      <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
        {/* Header row */}
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, mb: 1.5 }}>
          <Avatar sx={{ bgcolor: colColor, width: 38, height: 38, fontSize: 13, fontWeight: 700, flexShrink: 0 }}>
            {initials}
          </Avatar>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
              {candidate.firstName} {candidate.lastName}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <Building2 size={11} /> {candidate.department.name}
            </Typography>
          </Box>
          <Tooltip title={t('deleteCandidate')}>
            <IconButton size="small" onClick={() => onDelete(candidate.id)} sx={{ color: 'text.disabled', '&:hover': { color: '#ef4444' }, mt: -0.5 }}>
              <Trash2 size={14} />
            </IconButton>
          </Tooltip>
        </Box>

        {/* Info chips */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <Mail size={12} /> {candidate.email}
          </Typography>
          {candidate.phone && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <Phone size={12} /> {candidate.phone}
            </Typography>
          )}
          {candidate.probationEndDate && (
            <Typography variant="caption" sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: '#fbbf24' }}>
              <CalendarDays size={12} /> {t('probation')}: {new Date(candidate.probationEndDate).toLocaleDateString()}
            </Typography>
          )}
        </Box>

        {/* Notes */}
        {candidate.notes && (
          <Typography variant="caption" color="text.secondary" sx={{
            display: 'block', mb: 1.5, fontStyle: 'italic',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>
            "{candidate.notes}"
          </Typography>
        )}

        {/* Footer */}
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 0.5 }}>
          <Typography variant="caption" color="text.disabled">{days} {t('days')}</Typography>
          <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
            {candidate.cvUrl && (
              <Tooltip title={t('viewCVTooltip')}>
                <IconButton size="small" onClick={() => onViewCV(candidate)} sx={{ color: '#60a5fa' }}>
                  <FileText size={14} />
                </IconButton>
              </Tooltip>
            )}
            {candidate.status === 'APPLIED' && (
              <>
                <Tooltip title={t('moveToInterviewTooltip')}>
                  <Button size="small" variant="outlined" sx={{ fontSize: 10, px: 1, py: 0.25, borderColor: '#a78bfa', color: '#a78bfa', minWidth: 'auto' }}
                    onClick={() => onAction(candidate.id, 'INTERVIEW')}>
                    {t('interview')}
                  </Button>
                </Tooltip>
                <Tooltip title={t('rejectCandidate')}>
                  <Button size="small" variant="outlined" sx={{ fontSize: 10, px: 1, py: 0.25, borderColor: '#f87171', color: '#f87171', minWidth: 'auto' }}
                    onClick={() => onAction(candidate.id, 'REJECTED')}>
                    {t('reject')}
                  </Button>
                </Tooltip>
              </>
            )}
            {candidate.status === 'INTERVIEW' && (
              <>
                <Tooltip title={t('startProbation')}>
                  <Button size="small" variant="outlined" sx={{ fontSize: 10, px: 1, py: 0.25, borderColor: '#fbbf24', color: '#fbbf24', minWidth: 'auto' }}
                    onClick={() => {
                      const probEnd = new Date(Date.now() + PROBATION_DAYS * 86400000).toISOString();
                      onAction(candidate.id, 'PROBATION', { probationEndDate: probEnd });
                    }}>
                    {t('probation')}
                  </Button>
                </Tooltip>
                <Tooltip title={t('rejectCandidate')}>
                  <Button size="small" variant="outlined" sx={{ fontSize: 10, px: 1, py: 0.25, borderColor: '#f87171', color: '#f87171', minWidth: 'auto' }}
                    onClick={() => onAction(candidate.id, 'REJECTED')}>
                    {t('reject')}
                  </Button>
                </Tooltip>
              </>
            )}
            {candidate.status === 'PROBATION' && (
              <>
                <Tooltip title={t('acceptAndHireTooltip')}>
                  <Button size="small" variant="contained" sx={{ fontSize: 10, px: 1, py: 0.25, bgcolor: '#34d399', '&:hover': { bgcolor: '#10b981' }, minWidth: 'auto' }}
                    onClick={() => onAction(candidate.id, 'HIRED')}>
                    {t('acceptAndHire')} ✓
                  </Button>
                </Tooltip>
                <Tooltip title={t('rejectCandidate')}>
                  <Button size="small" variant="outlined" sx={{ fontSize: 10, px: 1, py: 0.25, borderColor: '#f87171', color: '#f87171', minWidth: 'auto' }}
                    onClick={() => onAction(candidate.id, 'REJECTED')}>
                    {t('reject')}
                  </Button>
                </Tooltip>
              </>
            )}
          </Box>
        </Box>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────
// Main Recruitment Page
// ─────────────────────────────────────────────────
export default function Recruitment() {
  const { mode } = useThemeMode();
  const { t } = useLanguage();
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deptFilterId, setDeptFilterId] = useState('all');

  // Add Candidate dialog
  const [addOpen, setAddOpen] = useState(false);
  const [addLoading, setAddLoading] = useState(false);
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', departmentId: '', notes: '' });
  const [cvFile, setCvFile] = useState<{ name: string; base64: string } | null>(null);
  const cvInputRef = useRef<HTMLInputElement>(null);

  // Hire dialog
  const [hireOpen, setHireOpen] = useState(false);
  const [hireCandidate, setHireCandidate] = useState<Candidate | null>(null);
  const [hireForm, setHireForm] = useState({ jobTitle: '', baseSalary: '' });
  const [hireLoading, setHireLoading] = useState(false);

  // CV preview dialog
  const [cvPreviewOpen, setCvPreviewOpen] = useState(false);
  const [previewCandidate, setPreviewCandidate] = useState<Candidate | null>(null);

  // Snackbar
  const [snack, setSnack] = useState<{ open: boolean; msg: string; severity: 'success' | 'error' }>({ open: false, msg: '', severity: 'success' });

  const showSnack = (msg: string, severity: 'success' | 'error' = 'success') =>
    setSnack({ open: true, msg, severity });

  const load = async () => {
    try {
      const [c, d] = await Promise.all([candidatesApi.getAll(), departmentsApi.getAll()]);
      setCandidates(c);
      setDepartments(d);
    } catch { showSnack('Failed to load data', 'error'); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  // ── CV upload ──────────────────────────────────
  const handleCvChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCvFile({ name: file.name, base64: reader.result as string });
    reader.readAsDataURL(file);
  };

  // ── Add Candidate ──────────────────────────────
  const validateAdd = () => {
    const errs: Record<string, string> = {};
    if (!form.firstName.trim()) errs.firstName = 'Required';
    if (!form.lastName.trim()) errs.lastName = 'Required';
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errs.email = 'Valid email required';
    if (!form.departmentId) errs.departmentId = 'Select a department';
    return errs;
  };

  const handleAdd = async () => {
    const errs = validateAdd();
    if (Object.keys(errs).length > 0) { setAddErrors(errs); return; }
    setAddLoading(true);
    try {
      await candidatesApi.create({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim() || undefined,
        appliedDepartmentId: form.departmentId,
        notes: form.notes.trim() || undefined,
        cvUrl: cvFile?.base64 || '',
        cvFileName: cvFile?.name || undefined,
      });
      showSnack('Candidate added successfully');
      setAddOpen(false);
      setForm({ firstName: '', lastName: '', email: '', phone: '', departmentId: '', notes: '' });
      setCvFile(null);
      setAddErrors({});
      load();
    } catch (e: any) {
      showSnack(e.message || 'Failed to add candidate', 'error');
    } finally { setAddLoading(false); }
  };

  // ── Move stage ────────────────────────────────
  const handleAction = async (id: string, status: CandidateStatus, extra?: any) => {
    if (status === 'HIRED') {
      const c = candidates.find(c => c.id === id);
      setHireCandidate(c || null);
      setHireForm({ jobTitle: '', baseSalary: '' });
      setHireOpen(true);
      return;
    }
    try {
      await candidatesApi.updateStatus(id, status, extra);
      const label = COLUMNS.find(c => c.status === status)?.label ?? status;
      showSnack(`Moved to ${label}`);
      load();
    } catch (e: any) { showSnack(e.message || 'Failed to update status', 'error'); }
  };

  // ── Hire ──────────────────────────────────────
  const handleHire = async () => {
    if (!hireCandidate) return;
    if (!hireForm.jobTitle.trim()) { showSnack('Job title is required', 'error'); return; }
    const salary = parseFloat(hireForm.baseSalary);
    if (isNaN(salary) || salary <= 0) { showSnack('Enter a valid base salary', 'error'); return; }
    setHireLoading(true);
    try {
      const result = await candidatesApi.hire(hireCandidate.id, { jobTitle: hireForm.jobTitle, baseSalary: salary });
      showSnack(result.message || `${hireCandidate.firstName} hired successfully!`);
      setHireOpen(false);
      load();
    } catch (e: any) { showSnack(e.message || 'Hire failed', 'error'); }
    finally { setHireLoading(false); }
  };

  // ── Delete ────────────────────────────────────
  const handleDelete = async (id: string) => {
    if (!confirm('Remove this candidate?')) return;
    try {
      await candidatesApi.delete(id);
      showSnack('Candidate removed');
      load();
    } catch { showSnack('Failed to delete', 'error'); }
  };

  // ── Filter ────────────────────────────────────
  const filtered = candidates.filter(c => {
    const matchDept = deptFilterId === 'all' || c.appliedDepartmentId === deptFilterId;
    if (!matchDept) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      c.firstName.toLowerCase().includes(q) ||
      c.lastName.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.department.name.toLowerCase().includes(q)
    );
  });

  const byStatus = (status: CandidateStatus) => filtered.filter(c => c.status === status);

  // ── Pipeline progress bar ─────────────────────
  const total = candidates.length;
  const hired = candidates.filter(c => c.status === 'HIRED').length;
  const conversionRate = total > 0 ? Math.round((hired / total) * 100) : 0;

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, height: '100%', display: 'flex', flexDirection: 'column', gap: 3 }}>
      {/* ── Header ──────────────────────────────── */}
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 800, mb: 0.5, display: 'flex', alignItems: 'center', gap: 1 }}>
            <Briefcase size={24} /> {t('recruitment')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('registerNewStaff')}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
          <TextField
            size="small" placeholder={t('searchCandidates')}
            value={search} onChange={e => setSearch(e.target.value)}
            InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }}
            sx={{ width: 220 }}
          />
          <Tooltip title={t('refreshTooltip')}><IconButton onClick={load} size="small"><RefreshCw size={18} /></IconButton></Tooltip>
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setAddOpen(true)} sx={{ borderRadius: 2, fontWeight: 700 }}>
            {t('addCandidate')}
          </Button>
        </Box>
      </Box>

      {/* ── Stats Bar ───────────────────────────── */}
      <Box sx={{
        display: 'flex', gap: 2, flexWrap: 'wrap', p: 2.5, borderRadius: 3,
        bgcolor: mode === 'light' ? 'white' : 'rgba(30,41,59,0.6)',
        border: '1px solid', borderColor: 'divider',
        boxShadow: mode === 'light' ? '0 2px 12px rgba(0,0,0,0.06)' : 'none',
      }}>
        {COLUMNS.map(col => (
          <Box key={col.status} sx={{ textAlign: 'center', minWidth: 70 }}>
            <Typography variant="h6" sx={{ fontWeight: 800, color: col.color }}>
              {byStatus(col.status).length}
            </Typography>
            <Typography variant="caption" color="text.secondary">{col.label}</Typography>
          </Box>
        ))}
        <Divider orientation="vertical" flexItem sx={{ mx: 1 }} />
        <Box sx={{ flex: 1, minWidth: 140 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
            <Typography variant="caption" color="text.secondary">{t('review')}</Typography>
            <Typography variant="caption" sx={{ fontWeight: 700, color: '#34d399' }}>{conversionRate}%</Typography>
          </Box>
          <LinearProgress variant="determinate" value={conversionRate}
            sx={{ height: 6, borderRadius: 3, bgcolor: 'action.hover', '& .MuiLinearProgress-bar': { bgcolor: '#34d399', borderRadius: 3 } }} />
          <Typography variant="caption" color="text.disabled">{hired} {t('hired')} / {total}</Typography>
        </Box>
      </Box>

      {/* ── Department + Role Filter Bar ────────── */}
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField
          select size="small"
          label={t('filterByDepartment')}
          value={deptFilterId}
          onChange={e => setDeptFilterId(e.target.value)}
          sx={{ minWidth: 220 }}
        >
          <MenuItem value="all">{t('allDepartments')}</MenuItem>
          {departments.map(d => (
            <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>
          ))}
        </TextField>
        {deptFilterId !== 'all' && (
          <Button size="small" variant="text" onClick={() => setDeptFilterId('all')} sx={{ fontWeight: 600 }}>
            Clear Filter
          </Button>
        )}
        {deptFilterId !== 'all' && (
          <Chip
            size="small"
            label={`${filtered.length} of ${candidates.length} candidates`}
            sx={{ fontWeight: 700, bgcolor: 'action.hover' }}
          />
        )}
      </Box>

      {/* ── Kanban Board ────────────────────────── */}
      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', pt: 8 }}><CircularProgress /></Box>
      ) : (
        <Box sx={{ display: 'flex', gap: 2, overflowX: 'auto', pb: 2, flex: 1, alignItems: 'flex-start' }}>
          {COLUMNS.map(col => {
            const cards = byStatus(col.status);
            return (
              <Box key={col.status} sx={{
                minWidth: 280, width: 280, flexShrink: 0, borderRadius: 3,
                bgcolor: col.bg, border: '1px solid',
                borderColor: mode === 'light' ? 'rgba(0,0,0,0.06)' : `${col.color}25`,
                display: 'flex', flexDirection: 'column', maxHeight: 'calc(100vh - 340px)',
              }}>
                {/* Column header */}
                <Box sx={{ p: 2, pb: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Box sx={{ color: col.color }}>{col.icon}</Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: col.color }}>
                      {col.label}
                    </Typography>
                  </Box>
                  <Chip label={cards.length} size="small"
                    sx={{ bgcolor: col.color, color: 'white', fontWeight: 700, height: 20, '& .MuiChip-label': { px: 1 } }} />
                </Box>
                <Divider sx={{ borderColor: `${col.color}30` }} />

                {/* Cards */}
                <Box sx={{ p: 1.5, overflowY: 'auto', flex: 1 }}>
                  {cards.length === 0 ? (
                    <Box sx={{ textAlign: 'center', py: 4, color: 'text.disabled' }}>
                      <Typography variant="caption">No candidates</Typography>
                    </Box>
                  ) : (
                    cards.map(candidate => (
                      <CandidateCard
                        key={candidate.id}
                        candidate={candidate}
                        colColor={col.color}
                        onAction={handleAction}
                        onDelete={handleDelete}
                        onViewCV={c => { setPreviewCandidate(c); setCvPreviewOpen(true); }}
                      />
                    ))
                  )}
                </Box>
              </Box>
            );
          })}
        </Box>
      )}

      {/* ── Add Candidate Dialog ─────────────────── */}
      <Dialog open={addOpen} onClose={() => setAddOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Plus size={20} /> {t('addCandidate')}</Box>
          <IconButton size="small" onClick={() => setAddOpen(false)}><X size={18} /></IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <TextField fullWidth label={`${t('firstNameLabel')} *`} value={form.firstName}
              error={!!addErrors.firstName} helperText={addErrors.firstName}
              onChange={e => { setForm(f => ({ ...f, firstName: e.target.value })); setAddErrors(er => ({ ...er, firstName: '' })); }} />
            <TextField fullWidth label={`${t('lastNameLabel')} *`} value={form.lastName}
              error={!!addErrors.lastName} helperText={addErrors.lastName}
              onChange={e => { setForm(f => ({ ...f, lastName: e.target.value })); setAddErrors(er => ({ ...er, lastName: '' })); }} />
          </Box>
          <TextField fullWidth label={`${t('emailLabel')} *`} type="email" value={form.email}
            error={!!addErrors.email} helperText={addErrors.email}
            onChange={e => { setForm(f => ({ ...f, email: e.target.value })); setAddErrors(er => ({ ...er, email: '' })); }} />
          <TextField fullWidth label={t('phoneLabel')} value={form.phone}
            onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
          <FormControl fullWidth error={!!addErrors.departmentId}>
            <InputLabel>{t('department')} *</InputLabel>
            <Select value={form.departmentId} label={`${t('department')} *`}
              onChange={e => { setForm(f => ({ ...f, departmentId: e.target.value })); setAddErrors(er => ({ ...er, departmentId: '' })); }}>
              {departments.map(d => <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>)}
            </Select>
            {addErrors.departmentId && <FormHelperText>{addErrors.departmentId}</FormHelperText>}
          </FormControl>
          <TextField fullWidth label={t('notesLabel')} multiline rows={2} value={form.notes}
            onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />

          {/* CV Upload */}
          <Box>
            <input ref={cvInputRef} type="file" accept=".pdf,.doc,.docx,image/*" style={{ display: 'none' }} onChange={handleCvChange} />
            <Button variant="outlined" startIcon={<Upload size={16} />} onClick={() => cvInputRef.current?.click()}
              sx={{ borderRadius: 2, borderStyle: 'dashed' }}>
              {cvFile ? cvFile.name : `${t('cv')} (PDF)`}
            </Button>
            {cvFile && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                ✓ {cvFile.name} ready to upload
              </Typography>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button onClick={() => setAddOpen(false)}>{t('cancel')}</Button>
          <Button variant="contained" onClick={handleAdd} disabled={addLoading} sx={{ borderRadius: 2, fontWeight: 700 }}>
            {addLoading ? <CircularProgress size={18} /> : t('addCandidate')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Hire Dialog ─────────────────────────── */}
      <Dialog open={hireOpen} onClose={() => setHireOpen(false)} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          <UserCheck size={20} style={{ color: '#34d399' }} />
          {t('acceptAndHire')}
        </DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
          {hireCandidate && (
            <Alert severity="success" sx={{ mb: 1 }}>
              {t('acceptAndHireTooltip')}: <strong>{hireCandidate.firstName} {hireCandidate.lastName}</strong>
            </Alert>
          )}
          <TextField fullWidth label={`${t('jobTitleLabel')} *`} value={hireForm.jobTitle}
            onChange={e => setHireForm(f => ({ ...f, jobTitle: e.target.value }))}
            placeholder={t('jobTitlePlaceholder')} />
          <TextField fullWidth label={`${t('baseMonthySalary')} *`} type="number" value={hireForm.baseSalary}
            onChange={e => setHireForm(f => ({ ...f, baseSalary: e.target.value }))}
            InputProps={{ startAdornment: <InputAdornment position="start">IQD</InputAdornment> }} />
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button onClick={() => setHireOpen(false)}>{t('cancel')}</Button>
          <Button variant="contained" onClick={handleHire} disabled={hireLoading}
            sx={{ bgcolor: '#34d399', '&:hover': { bgcolor: '#10b981' }, borderRadius: 2, fontWeight: 700 }}>
            {hireLoading ? <CircularProgress size={18} /> : t('acceptAndHire')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── CV Preview Dialog ────────────────────── */}
      <Dialog open={cvPreviewOpen} onClose={() => setCvPreviewOpen(false)} maxWidth="md" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <FileText size={20} />
            {previewCandidate ? `${previewCandidate.firstName} ${previewCandidate.lastName} — CV` : 'CV Preview'}
          </Box>
          <IconButton size="small" onClick={() => setCvPreviewOpen(false)}><X size={18} /></IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, py: 5 }}>
          {previewCandidate?.cvUrl && (
            previewCandidate.cvUrl.startsWith('data:image') ? (
              <Box sx={{ textAlign: 'center', width: '100%', px: 2 }}>
                <img src={previewCandidate.cvUrl} alt="CV" style={{ maxWidth: '100%', maxHeight: 420, objectFit: 'contain', borderRadius: 8 }} />
                <Box sx={{ mt: 2, display: 'flex', gap: 2, justifyContent: 'center' }}>
                  <Button
                    variant="outlined"
                    startIcon={<Eye size={16} />}
                    onClick={() => { const w = window.open(); if (w) { w.document.write(`<img src="${previewCandidate.cvUrl}" style="max-width:100%"/>`); } }}
                  >
                    سی ڤی (CV) بینین
                  </Button>
                  <Button
                    variant="contained"
                    startIcon={<Download size={16} />}
                    href={previewCandidate.cvUrl}
                    download={previewCandidate.cvFileName || 'cv'}
                  >
                    داگرتنی CV
                  </Button>
                </Box>
              </Box>
            ) : (
              <Box sx={{ textAlign: 'center', py: 3 }}>
                <Box sx={{ mb: 3 }}>
                  <FileText size={64} style={{ opacity: 0.25 }} />
                </Box>
                <Typography variant="h6" fontWeight={700} sx={{ mb: 1 }}>
                  {previewCandidate.cvFileName || 'CV'}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 4 }}>
                  {previewCandidate.cvUrl.startsWith('data:application/pdf') ? 'PDF' : 'فایلی CV'}
                </Typography>
                <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center', flexWrap: 'wrap' }}>
                  {previewCandidate.cvUrl.startsWith('data:') && (
                    <Button
                      variant="outlined"
                      startIcon={<Eye size={16} />}
                      onClick={() => {
                        const w = window.open('', '_blank');
                        if (w) {
                          w.document.write(`<html><body style="margin:0;background:#000"><embed src="${previewCandidate.cvUrl}" width="100%" height="100%" type="application/pdf"/></body></html>`);
                          w.document.close();
                        }
                      }}
                    >
                      سی ڤی (CV) بینین
                    </Button>
                  )}
                  <Button
                    variant="contained"
                    startIcon={<Download size={16} />}
                    href={previewCandidate.cvUrl}
                    download={previewCandidate.cvFileName || 'cv.pdf'}
                  >
                    داگرتنی CV
                  </Button>
                </Box>
              </Box>
            )
          )}
        </DialogContent>
      </Dialog>

      {/* ── Snackbar ─────────────────────────────── */}
      <Snackbar open={snack.open} autoHideDuration={4000} onClose={() => setSnack(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity={snack.severity} onClose={() => setSnack(s => ({ ...s, open: false }))} sx={{ borderRadius: 2 }}>
          {snack.msg}
        </Alert>
      </Snackbar>
    </Box>
  );
}
