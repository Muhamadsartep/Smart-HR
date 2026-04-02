import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Button, TextField, MenuItem, Select, FormControl, InputLabel,
  Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Chip, Snackbar, Alert, CircularProgress, Divider, Skeleton,
} from '@mui/material';
import { Calculator, Send, Clock, Globe, Building2 } from 'lucide-react';
import { format } from 'date-fns';
import { announcementsApi, departmentsApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';

interface HistoryItem {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  targetDepartment: { name: string } | null;
}

export default function AccountingMessages() {
  const { t } = useLanguage();
  const { mode } = useThemeMode();

  const [departments, setDepartments] = useState<any[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const [form, setForm] = useState({ title: '', content: '', targetDepartmentId: '' });
  const [sending, setSending] = useState(false);
  const [snack, setSnack] = useState<{ open: boolean; msg: string; sev: 'success' | 'error' }>({
    open: false, msg: '', sev: 'success',
  });

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const data = await announcementsApi.history();
      setHistory(data);
    } catch { /* silent */ }
    setLoadingHistory(false);
  }, []);

  useEffect(() => {
    departmentsApi.getAll().then(setDepartments).catch(() => {});
    loadHistory();
  }, [loadHistory]);

  const handleSend = async () => {
    if (!form.title.trim() || !form.content.trim()) return;
    setSending(true);
    try {
      await announcementsApi.create({
        title: form.title.trim(),
        content: form.content.trim(),
        targetDepartmentId: form.targetDepartmentId || null,
      });
      setForm({ title: '', content: '', targetDepartmentId: '' });
      setSnack({ open: true, msg: t('messageSent'), sev: 'success' });
      loadHistory();
    } catch {
      setSnack({ open: true, msg: 'Failed to send message.', sev: 'error' });
    }
    setSending(false);
  };

  const headerBg = mode === 'light'
    ? 'linear-gradient(135deg, #92400e 0%, #b45309 100%)'
    : 'linear-gradient(135deg, #1c0a00 0%, #78350f 100%)';

  const cardBg = mode === 'light' ? 'rgba(255,255,255,0.9)' : 'rgba(30,41,59,0.9)';

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, display: 'flex', flexDirection: 'column', gap: 3 }}>

      {/* ── Header ── */}
      <Box sx={{
        borderRadius: 4, p: 3,
        background: headerBg,
        display: 'flex', alignItems: 'center', gap: 2,
      }}>
        <Box sx={{
          width: 52, height: 52, borderRadius: 3,
          bgcolor: 'rgba(255,255,255,0.15)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          flexShrink: 0,
        }}>
          <Calculator size={28} color="#fff" />
        </Box>
        <Box>
          <Typography variant="h5" fontWeight={800} color="white">{t('accountingCenter')}</Typography>
          <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.65)', mt: 0.25 }}>
            Send targeted department messages and view your sent history
          </Typography>
        </Box>
      </Box>

      {/* ── Compose Form ── */}
      <Paper elevation={0} sx={{
        borderRadius: 3, p: 3,
        background: cardBg,
        backdropFilter: 'blur(16px)',
        border: '1px solid',
        borderColor: mode === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)',
      }}>
        <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Send size={18} />
          {t('newMessage')}
        </Typography>
        <Divider sx={{ mb: 2.5 }} />

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {/* Title */}
          <TextField
            label={t('announcementTitle')}
            value={form.title}
            onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
            fullWidth
            required
            size="small"
            inputProps={{ maxLength: 120 }}
          />

          {/* Target Department — required for Accounting */}
          <FormControl fullWidth size="small" required>
            <InputLabel>{t('targetDepartment')}</InputLabel>
            <Select
              value={form.targetDepartmentId}
              label={t('targetDepartment')}
              onChange={e => setForm(f => ({ ...f, targetDepartmentId: e.target.value }))}
            >
              <MenuItem value="">
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Globe size={14} />
                  {t('allStaff')}
                </Box>
              </MenuItem>
              {departments.map(dep => (
                <MenuItem key={dep.id} value={dep.id}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Building2 size={14} />
                    {dep.name}
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {/* Message body */}
          <TextField
            label={t('messageContent')}
            value={form.content}
            onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
            fullWidth
            required
            multiline
            rows={4}
            placeholder="e.g. Salaries for this month are ready for collection..."
          />

          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button
              variant="contained"
              startIcon={sending ? <CircularProgress size={16} color="inherit" /> : <Send size={16} />}
              onClick={handleSend}
              disabled={sending || !form.title.trim() || !form.content.trim()}
              sx={{
                borderRadius: 2, fontWeight: 700, px: 3,
                background: 'linear-gradient(135deg, #b45309, #d97706)',
                '&:hover': { background: 'linear-gradient(135deg, #92400e, #b45309)' },
              }}
            >
              {sending ? t('sending') : t('sendMessage')}
            </Button>
          </Box>
        </Box>
      </Paper>

      {/* ── Sent History Table ── */}
      <Paper elevation={0} sx={{
        borderRadius: 3, p: 3,
        background: cardBg,
        backdropFilter: 'blur(16px)',
        border: '1px solid',
        borderColor: mode === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)',
      }}>
        <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Clock size={18} />
          {t('sentHistory')}
          {!loadingHistory && (
            <Chip label={history.length} size="small" sx={{ ml: 'auto', fontWeight: 700, height: 22, fontSize: 11 }} />
          )}
        </Typography>
        <Divider sx={{ mb: 2 }} />

        {loadingHistory ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {[1, 2, 3].map(i => <Skeleton key={i} variant="rounded" height={52} sx={{ borderRadius: 2 }} />)}
          </Box>
        ) : history.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 6, color: 'text.secondary' }}>
            <Clock size={44} style={{ opacity: 0.15, marginBottom: 10 }} />
            <Typography variant="body2">{t('noHistory')}</Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>
                    {t('announcementTitle')}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>
                    {t('messageContent')}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>
                    {t('sentTo')}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>
                    {t('timestamp')}
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {history.map((item) => (
                  <TableRow key={item.id} hover sx={{ '&:last-child td': { border: 0 } }}>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>{item.title}</Typography>
                    </TableCell>
                    <TableCell>
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{
                          maxWidth: 280,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.content}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        icon={item.targetDepartment ? <Building2 size={11} /> : <Globe size={11} />}
                        label={item.targetDepartment ? item.targetDepartment.name : t('allStaff')}
                        sx={{
                          fontSize: 11, fontWeight: 600, height: 22,
                          bgcolor: item.targetDepartment ? 'rgba(59,130,246,0.1)' : 'rgba(16,185,129,0.1)',
                          color: item.targetDepartment ? '#3b82f6' : '#10b981',
                          border: '1px solid',
                          borderColor: item.targetDepartment ? 'rgba(59,130,246,0.2)' : 'rgba(16,185,129,0.2)',
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                        {format(new Date(item.createdAt), 'dd MMM yyyy, HH:mm')}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {/* ── Snackbar ── */}
      <Snackbar
        open={snack.open}
        autoHideDuration={4000}
        onClose={() => setSnack(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={snack.sev} sx={{ width: '100%' }}>{snack.msg}</Alert>
      </Snackbar>
    </Box>
  );
}
