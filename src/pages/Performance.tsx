import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Card, CardContent, Grid, Button, Avatar,
  TextField, MenuItem, Slider, Chip, CircularProgress, Dialog,
  DialogTitle, DialogContent, DialogActions, IconButton, LinearProgress,
  Table, TableBody, TableCell, TableHead, TableRow, TableContainer,
  Snackbar, Alert, Tooltip
} from '@mui/material';
import { Star, Plus, Trash2, Trophy, X, Gift } from 'lucide-react';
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

  const [form, setForm] = useState({ employeeId: '', score: 75, notes: '', date: new Date().toISOString().slice(0, 10) });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, e] = await Promise.all([performanceApi.getAll(), employeesApi.getAll()]);
      setReviews(Array.isArray(r) ? r : []);
      setEmployees(Array.isArray(e) ? e : []);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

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

  /* ── Stats ── */
  const avgScore = reviews.length ? Math.round(reviews.reduce((s, r) => s + r.score, 0) / reviews.length) : 0;
  const exceptional = reviews.filter(r => r.score > 90).length;

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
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
          New Review
        </Button>
      </Box>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        Evaluate staff and automatically reward top performers
      </Typography>

      {/* ── Summary Cards ── */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        {[
          { label: 'Total Reviews', value: reviews.length, color: '#2b7cee', icon: <Star size={22} /> },
          { label: 'Average Score', value: `${avgScore}/100`, color: scoreColor(avgScore), icon: <Trophy size={22} /> },
          { label: 'Exceptional (>90)', value: exceptional, color: '#10b981', icon: <Gift size={22} /> },
        ].map(c => (
          <Grid size={{ xs: 12, sm: 4 }} key={c.label}>
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
                <CardContent sx={{ display: 'flex', gap: 2, alignItems: 'center', py: 2.5 }}>
                  <Box sx={{ p: 1.5, bgcolor: c.color + '18', borderRadius: 2, color: c.color }}>{c.icon}</Box>
                  <Box>
                    <Typography variant="h5" fontWeight={800} sx={{ color: c.color }}>{c.value}</Typography>
                    <Typography variant="body2" color="text.secondary">{c.label}</Typography>
                  </Box>
                </CardContent>
              </Card>
            </motion.div>
          </Grid>
        ))}
      </Grid>

      {/* ── Reviews Table ── */}
      <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4 }}>
        <CardContent sx={{ p: 3 }}>
          <Typography variant="h6" fontWeight={700} sx={{ mb: 2 }}>Review History</Typography>
          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
          ) : reviews.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 6 }}>
              No reviews yet. Click "New Review" to add the first one.
            </Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: 'action.hover' }}>
                    {['Employee', 'Department', 'Score', 'Rating', 'Notes', 'Date', ''].map(h => (
                      <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {reviews.map((r, i) => (
                    <motion.tr
                      key={r.id}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.03 }}
                      component={TableRow}
                      hover
                    >
                      <TableCell>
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
                      <TableCell>{r.employee?.department?.name}</TableCell>
                      <TableCell>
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
                      <TableCell>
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
                      <TableCell>
                        <Typography variant="caption" sx={{ maxWidth: 200, display: 'block' }} noWrap>{r.notes}</Typography>
                      </TableCell>
                      <TableCell>{new Date(r.date).toLocaleDateString()}</TableCell>
                      <TableCell>
                        <Box sx={{ display: 'flex', gap: 0.5 }}>
                          {r.score > 90 && (
                            <Tooltip title="Grant Bonus">
                              <IconButton
                                size="small"
                                sx={{ color: '#f59e0b' }}
                                onClick={() => setBonusDialog({ open: true, review: r })}
                              >
                                <Gift size={16} />
                              </IconButton>
                            </Tooltip>
                          )}
                          <Tooltip title="Delete">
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
        </CardContent>
      </Card>

      {/* ── New Review Dialog ── */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700 }}>
          New Performance Review
          <IconButton onClick={() => setDialogOpen(false)} size="small"><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ p: 3 }}>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12 }}>
              <TextField
                select fullWidth label="Employee" value={form.employeeId}
                onChange={e => setForm(f => ({ ...f, employeeId: e.target.value }))}
              >
                {employees.map(e => (
                  <MenuItem key={e.id} value={e.id}>
                    {e.firstName} {e.lastName} — {e.jobTitle}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12 }}>
              <Typography gutterBottom fontWeight={600}>
                Score: <span style={{ color: scoreColor(form.score), fontWeight: 800 }}>{form.score}/100</span>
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
                fullWidth multiline rows={3} label="Notes & Comments"
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Describe the employee's performance, strengths, areas for improvement..."
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth type="date" label="Review Date"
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
            Submit Review
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Exceptional Performance Bonus Dialog ── */}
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
          Exceptional Performance!
        </DialogTitle>
        <DialogContent sx={{ textAlign: 'center', pb: 1 }}>
          <Typography variant="body1" sx={{ mb: 3 }}>
            <strong>{bonusDialog.review?.employee?.firstName} {bonusDialog.review?.employee?.lastName}</strong> scored{' '}
            <span style={{ color: '#10b981', fontWeight: 800, fontSize: '1.2rem' }}>{bonusDialog.review?.score}/100</span>.
            <br />Would you like to grant a performance bonus?
          </Typography>
          <TextField
            fullWidth
            label="Bonus Amount ($)"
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
            Grant Bonus
          </Button>
          <Button fullWidth color="inherit" onClick={() => setBonusDialog({ open: false, review: null })}>
            Maybe Later
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Snackbar ── */}
      <Snackbar open={snackbar.open} autoHideDuration={5000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity={snackbar.severity} onClose={() => setSnackbar(s => ({ ...s, open: false }))} sx={{ width: '100%' }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
