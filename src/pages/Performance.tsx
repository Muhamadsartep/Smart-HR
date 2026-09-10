import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, Card, CardContent, Grid, Button, Avatar,
  TextField, MenuItem, Slider, Chip, CircularProgress, Dialog,
  DialogTitle, DialogContent, DialogActions, IconButton, LinearProgress,
  Table, TableBody, TableCell, TableHead, TableRow, TableContainer,
  Snackbar, Alert, Tooltip, InputAdornment
} from '@mui/material';
import { Star, Plus, Trash2, Trophy, X, Gift, Search, Filter } from 'lucide-react';
import { motion } from 'motion/react';
import { performanceApi, employeesApi, adjustmentsApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';

function scoreColor(score: number) {
  if (score >= 90) return '#10b981';
  if (score >= 70) return '#2b7cee';
  if (score >= 50) return '#f59e0b';
  return '#ef4444';
}
function scoreLabel(score: number) {
  if (score >= 90) return 'Exceptional';
  if (score >= 70) return 'Good';
  if (score >= 50) return 'Fair';
  return 'Needs Improvement';
}

export default function Performance() {
  const { t } = useLanguage();
  const [reviews, setReviews] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [bonusDialog, setBonusDialog] = useState<{ open: boolean; review: any | null }>({ open: false, review: null });
  const [bonusAmount, setBonusAmount] = useState('500');
  const [submitting, setSubmitting] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' | 'info' });

  // ── Form state ────────────────────────────────────────────
  const [form, setForm] = useState({ employeeId: '', score: 75, notes: '', date: new Date().toISOString().slice(0, 10) });
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [isEmployeeDropdownOpen, setIsEmployeeDropdownOpen] = useState(false);

  // ── Column filters ────────────────────────────────────────
  const [nameFilter, setNameFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [minScore, setMinScore] = useState(0);

  // ── Pagination state ──────────────────────────────────────
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, e] = await Promise.all([performanceApi.getAll(), employeesApi.getAll()]);
      setReviews(Array.isArray(r) ? r : []);
      setEmployees(Array.isArray(e) ? e : []);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── Auto-fill department from selected employee ───────────
  const selectedEmployee = useMemo(
    () => employees.find(e => e.id === form.employeeId) || null,
    [employees, form.employeeId]
  );

  // ── Unique departments from reviews ──────────────────────
  const reviewDepts = useMemo(() => {
    const depts = [...new Set(reviews.map(r => r.employee?.department?.name).filter(Boolean))];
    return ['All', ...depts];
  }, [reviews]);

  // ── Filtered reviews ─────────────────────────────────────
  const filteredReviews = useMemo(() => reviews.filter(r => {
    const name = `${r.employee?.firstName} ${r.employee?.lastName}`.toLowerCase();
    const matchName = !nameFilter || name.includes(nameFilter.toLowerCase());
    const matchDept = deptFilter === 'All' || r.employee?.department?.name === deptFilter;
    const matchScore = r.score >= minScore;
    return matchName && matchDept && matchScore;
  }), [reviews, nameFilter, deptFilter, minScore]);

  useEffect(() => { setPage(1); }, [nameFilter, deptFilter, minScore]);

  const totalPages = Math.ceil(filteredReviews.length / PAGE_SIZE);
  const paginatedReviews = filteredReviews.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleSubmit = async () => {
    if (!form.employeeId || !form.notes.trim()) {
      setSnackbar({ open: true, message: 'Please fill in all fields.', severity: 'error' }); return;
    }
    setSubmitting(true);
    try {
      const newReview = await performanceApi.create({ ...form });
      setReviews(prev => [newReview, ...prev]);
      setDialogOpen(false);
      setForm({ employeeId: '', score: 75, notes: '', date: new Date().toISOString().slice(0, 10) });
      setSnackbar({ open: true, message: 'Performance review submitted.', severity: 'success' });
      if (newReview.score > 90) {
        setBonusDialog({ open: true, review: newReview });
      }
    } catch {
      setSnackbar({ open: true, message: 'Failed to submit review.', severity: 'error' });
    } finally { setSubmitting(false); }
  };

  const handleGrantBonus = async () => {
    if (!bonusDialog.review) return;
    setSubmitting(true);
    try {
      const emp = bonusDialog.review.employee;
      await adjustmentsApi.createBonus({
        employeeId: bonusDialog.review.employeeId,
        amount: Number(bonusAmount),
        reason: `Exceptional performance bonus — Score: ${bonusDialog.review.score}/100`,
        date: new Date().toISOString().slice(0, 10),
      });
      setBonusDialog({ open: false, review: null });
      setSnackbar({ open: true, message: `Bonus of $${bonusAmount} granted to ${emp?.firstName} ${emp?.lastName}!`, severity: 'success' });
    } catch {
      setSnackbar({ open: true, message: 'Failed to create bonus.', severity: 'error' });
    } finally { setSubmitting(false); }
  };

  const handleDelete = async (id: string) => {
    try {
      await performanceApi.delete(id);
      setReviews(prev => prev.filter(r => r.id !== id));
    } catch {
      setSnackbar({ open: true, message: 'Delete failed.', severity: 'error' });
    }
  };

  const avgScore = reviews.length ? Math.round(reviews.reduce((s, r) => s + r.score, 0) / reviews.length) : 0;
  const exceptional = reviews.filter(r => r.score > 90).length;

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      {/* ── Header ─────────────────────────────────────────── */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1, flexWrap: 'wrap', gap: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Star size={28} color="#f59e0b" />
          <Typography variant="h4" fontWeight={700}>{t('performance')}</Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<Plus size={18} />}
          onClick={() => setDialogOpen(true)}
          sx={{ borderRadius: 2 }}
        >
          {t('newReview')}
        </Button>
      </Box>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        {t('evaluateStaff')}
      </Typography>

      {/* ── Summary Cards ─────────────────────────────────── */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        {[
          { label: t('reviewHistory'), value: reviews.length, color: '#2b7cee', icon: <Star size={22} /> },
          { label: 'Average Score', value: `${avgScore}/100`, color: scoreColor(avgScore), icon: <Trophy size={22} /> },
          { label: 'Exceptional (>90)', value: exceptional, color: '#10b981', icon: <Gift size={22} /> },
        ].map(c => (
          <Grid size={{ xs: 12, sm: 4 }} key={c.label}>
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="h-full">
              <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 p-5 flex items-center gap-4 h-full transition-transform hover:-translate-y-1">
                <Box sx={{ p: 1.5, bgcolor: c.color + '18', borderRadius: 2, color: c.color }}>{c.icon}</Box>
                <Box>
                  <Typography variant="h5" fontWeight={800} sx={{ color: c.color }}>{c.value}</Typography>
                  <Typography variant="body2" color="text.secondary">{c.label}</Typography>
                </Box>
              </div>
            </motion.div>
          </Grid>
        ))}
      </Grid>

      {/* ── Reviews Table with Column Filters ────────────── */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden">
        <Box sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="h6" fontWeight={700} sx={{ mb: 2.5 }}>{t('reviewHistory')}</Typography>

          {/* Column Filters */}
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                size="small" fullWidth
                placeholder={t('filterByName')}
                value={nameFilter}
                onChange={e => setNameFilter(e.target.value)}
                InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <TextField
                select size="small" fullWidth
                label={t('filterByDept')}
                value={deptFilter}
                onChange={e => setDeptFilter(e.target.value)}
              >
                {reviewDepts.map(d => (
                  <MenuItem key={d} value={d}>{d === 'All' ? t('allDepartments') : d}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Box sx={{ px: 1 }}>
                <Typography variant="caption" color="text.secondary" fontWeight={600}>
                  {t('filterByScore')}: ≥ {minScore}
                </Typography>
                <Slider
                  size="small"
                  value={minScore}
                  min={0} max={100} step={10}
                  onChange={(_, v) => setMinScore(v as number)}
                  sx={{ mt: 0.5 }}
                  marks={[{ value: 0, label: '0' }, { value: 50, label: '50' }, { value: 90, label: '90' }]}
                />
              </Box>
            </Grid>
          </Grid>

          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Chip
              label={`${filteredReviews.length} / ${reviews.length} records`}
              size="small"
              icon={<Filter size={12} />}
              sx={{ bgcolor: 'action.hover', fontWeight: 600 }}
            />
            {(nameFilter || deptFilter !== 'All' || minScore > 0) && (
              <Button size="small" variant="text" onClick={() => { setNameFilter(''); setDeptFilter('All'); setMinScore(0); }}>
                Clear Filters
              </Button>
            )}
          </Box>

          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
          ) : filteredReviews.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 6 }}>
              {reviews.length === 0
                ? `No reviews yet. Click "${t('newReview')}" to add the first one.`
                : 'No reviews match the current filters.'}
            </Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: '#f9fafb' }}>
                    {[t('reviewEmployee'), t('reviewDepartment'), t('reviewScore'), t('reviewRating'), t('reviewNotes'), t('reviewDate'), ''].map(h => (
                      <TableCell key={h} sx={{ fontWeight: 700, color: '#4b5563', borderBottom: '1px solid #f3f4f6' }}>{h}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paginatedReviews.map((r, i) => (
                    <motion.tr
                      key={r.id}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.03 }}
                      className="hover:bg-gray-50 dark:bg-gray-900 transition-colors"
                    >
                      <TableCell sx={{ borderBottom: '1px solid #f3f4f6', py: 1.5 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                          <Avatar src={r.employee?.avatar} sx={{ width: 32, height: 32 }} />
                          <Box>
                            <Typography variant="body2" fontWeight={600} noWrap>
                              {r.employee?.firstName} {r.employee?.lastName}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">{r.employee?.jobTitle}</Typography>
                          </Box>
                        </Box>
                      </TableCell>
                      <TableCell sx={{ borderBottom: '1px solid #f3f4f6' }}>
                        <Typography variant="body2" fontWeight={600} sx={{ color: '#374151' }}>{r.employee?.department?.name || '—'}</Typography>
                      </TableCell>
                      <TableCell sx={{ borderBottom: '1px solid #f3f4f6' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Typography fontWeight={800} sx={{ color: scoreColor(r.score), minWidth: 36 }}>
                            {r.score}
                          </Typography>
                          <LinearProgress
                            variant="determinate"
                            value={r.score}
                            sx={{
                              width: 60, height: 6, borderRadius: 3,
                              bgcolor: 'action.hover',
                              '& .MuiLinearProgress-bar': { bgcolor: scoreColor(r.score) },
                            }}
                          />
                        </Box>
                      </TableCell>
                      <TableCell sx={{ borderBottom: '1px solid #f3f4f6' }}>
                        <Chip
                          label={scoreLabel(r.score)}
                          size="small"
                          sx={{
                            bgcolor: scoreColor(r.score) + '18',
                            color: scoreColor(r.score),
                            fontWeight: 700, fontSize: 11,
                          }}
                          icon={r.score > 90 ? <Trophy size={12} /> : undefined}
                        />
                      </TableCell>
                      <TableCell sx={{ borderBottom: '1px solid #f3f4f6' }}>
                        <Typography variant="caption" sx={{ maxWidth: 200, display: 'block', color: '#6b7280' }} noWrap>{r.notes}</Typography>
                      </TableCell>
                      <TableCell sx={{ borderBottom: '1px solid #f3f4f6', color: '#6b7280', fontSize: '0.875rem' }}>{new Date(r.date).toLocaleDateString()}</TableCell>
                      <TableCell sx={{ borderBottom: '1px solid #f3f4f6' }}>
                        <Box sx={{ display: 'flex', gap: 0.5 }}>
                          {r.score > 90 && (
                            <Tooltip title={t('grantBonus')}>
                              <IconButton
                                size="small"
                                sx={{ color: '#f59e0b' }}
                                onClick={() => setBonusDialog({ open: true, review: r })}
                              >
                                <Gift size={16} />
                              </IconButton>
                            </Tooltip>
                          )}
                          <Tooltip title={t('deleteReview')}>
                            <IconButton size="small" color="error" onClick={() => handleDelete(r.id)}>
                              <Trash2 size={16} />
                            </IconButton>
                          </Tooltip>
                        </Box>
                      </TableCell>
                    </motion.tr>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}

          {/* ── Circular Pagination ─────────────────────────────────── */}
          {totalPages > 1 && (
            <div className="flex justify-center items-center gap-2 mt-6 mb-2">
              {Array.from({ length: totalPages }).map((_, idx) => {
                const pageNum = idx + 1;
                const isActive = pageNum === page;
                return (
                  <button
                    key={pageNum}
                    onClick={() => setPage(pageNum)}
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-medium transition-all duration-200 ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-md'
                        : 'border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:bg-gray-800'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
            </div>
          )}
        </Box>
      </div>

      {/* ── New Review Dialog ─────────────────────────────── */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700 }}>
          {t('newReview')}
          <IconButton onClick={() => setDialogOpen(false)} size="small"><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ p: 3 }}>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12 }}>
              <Box sx={{ position: 'relative' }}>
                <TextField
                  fullWidth
                  label={t('reviewEmployee')}
                  value={isEmployeeDropdownOpen ? employeeSearch : (selectedEmployee ? `${selectedEmployee.firstName} ${selectedEmployee.lastName} — ${selectedEmployee.jobTitle}` : '')}
                  onChange={(e) => {
                    setEmployeeSearch(e.target.value);
                    if (!isEmployeeDropdownOpen) setIsEmployeeDropdownOpen(true);
                  }}
                  onFocus={() => setIsEmployeeDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setIsEmployeeDropdownOpen(false), 200)}
                  placeholder="گەڕان بەدوای کارمەند..."
                  autoComplete="off"
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 3,
                    }
                  }}
                />
                {isEmployeeDropdownOpen && (
                  <ul className="absolute z-50 max-h-48 overflow-y-auto bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-800 rounded-xl shadow-lg w-full mt-1 p-1 list-none m-0">
                    {employees
                      .filter(e => {
                        const q = employeeSearch.toLowerCase();
                        return (e.firstName?.toLowerCase().includes(q) || e.lastName?.toLowerCase().includes(q) || e.jobTitle?.toLowerCase().includes(q));
                      })
                      .map(e => (
                        <li
                          key={e.id}
                          className="px-4 py-2 hover:bg-blue-50 cursor-pointer rounded-lg text-sm text-gray-700 dark:text-gray-300 transition-colors"
                          onMouseDown={(ev) => {
                            // use onMouseDown to fire before input onBlur
                            ev.preventDefault();
                            setForm(f => ({ ...f, employeeId: e.id }));
                            setEmployeeSearch('');
                            setIsEmployeeDropdownOpen(false);
                          }}
                        >
                          <div className="font-semibold">{e.firstName} {e.lastName}</div>
                          <div className="text-xs text-gray-500 dark:text-gray-400">{e.jobTitle}</div>
                        </li>
                      ))}
                    {employees.filter(e => {
                        const q = employeeSearch.toLowerCase();
                        return (e.firstName?.toLowerCase().includes(q) || e.lastName?.toLowerCase().includes(q) || e.jobTitle?.toLowerCase().includes(q));
                      }).length === 0 && (
                        <li className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400 text-center">هیچ کارمەندێک نەدۆزرایەوە</li>
                    )}
                  </ul>
                )}
              </Box>
            </Grid>

            {/* Read-only Department auto-fill */}
            {selectedEmployee && (
              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  label={t('reviewDepartment')}
                  value={selectedEmployee.department?.name || '—'}
                  InputProps={{ readOnly: true }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'action.hover' } }}
                />
              </Grid>
            )}

            <Grid size={{ xs: 12 }}>
              <Typography gutterBottom fontWeight={600}>
                {t('reviewScore')}: <span style={{ color: scoreColor(form.score), fontWeight: 800 }}>{form.score}/100</span>
                <Chip
                  label={scoreLabel(form.score)}
                  size="small"
                  sx={{ ml: 1, bgcolor: scoreColor(form.score) + '18', color: scoreColor(form.score), fontWeight: 700 }}
                />
              </Typography>
              <Slider
                value={form.score}
                min={1} max={100} step={1}
                onChange={(_, v) => setForm(f => ({ ...f, score: v as number }))}
                sx={{ color: scoreColor(form.score) }}
                marks={[
                  { value: 50, label: '50' },
                  { value: 70, label: '70' },
                  { value: 90, label: '90' },
                ]}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth multiline rows={3} label={t('reviewNotes')}
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder={t('reviewNotes')}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth type="date" label={t('reviewDate')}
                value={form.date}
                onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 2.5 }}>
          <Button onClick={() => setDialogOpen(false)} color="inherit">Cancel</Button>
          <Button variant="contained" onClick={handleSubmit} disabled={submitting}
            startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <Star size={16} />}>
            {t('submitReview')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Exceptional Performance Bonus Dialog ──────────── */}
      <Dialog open={bonusDialog.open} onClose={() => setBonusDialog({ open: false, review: null })} maxWidth="xs" fullWidth
        PaperProps={{ sx: { borderRadius: 4, overflow: 'visible' } }}>
        <Box sx={{
          position: 'absolute', top: -40, left: '50%', transform: 'translateX(-50%)',
          width: 80, height: 80, borderRadius: '50%',
          bgcolor: '#f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 8px 32px #f59e0b44',
        }}>
          <Trophy size={36} color="white" />
        </Box>
        <DialogTitle sx={{ textAlign: 'center', pt: 7, fontWeight: 800, fontSize: '1.3rem' }}>
          {t('exceptionalPerformance')}
        </DialogTitle>
        <DialogContent sx={{ textAlign: 'center', pb: 1 }}>
          <Typography variant="body1" sx={{ mb: 3 }}>
            <strong>{bonusDialog.review?.employee?.firstName} {bonusDialog.review?.employee?.lastName}</strong> scored{' '}
            <span style={{ color: '#10b981', fontWeight: 800, fontSize: '1.2rem' }}>{bonusDialog.review?.score}/100</span>.
            <br />Would you like to grant a performance bonus?
          </Typography>
          <TextField
            fullWidth
            label={`${t('bonusAmount')} ($)`}
            type="number"
            value={bonusAmount}
            onChange={e => setBonusAmount(e.target.value)}
            InputProps={{ startAdornment: <Typography sx={{ mr: 1, color: 'text.secondary' }}>$</Typography> }}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2.5, flexDirection: 'column', gap: 1 }}>
          <Button
            fullWidth variant="contained"
            sx={{ bgcolor: '#f59e0b', '&:hover': { bgcolor: '#d97706' }, fontWeight: 700, py: 1.2 }}
            startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <Gift size={18} />}
            onClick={handleGrantBonus}
            disabled={submitting}
          >
            {t('grantBonus')}
          </Button>
          <Button fullWidth color="inherit" onClick={() => setBonusDialog({ open: false, review: null })}>
            {t('maybeLater')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Snackbar ───────────────────────────────────────── */}
      <Snackbar open={snackbar.open} autoHideDuration={5000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        <Alert severity={snackbar.severity} onClose={() => setSnackbar(s => ({ ...s, open: false }))} sx={{ width: '100%' }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
