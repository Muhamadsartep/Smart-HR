import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Button, Card, CardContent, Avatar, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, MenuItem, Select, FormControl, InputLabel,
  IconButton, Skeleton, Divider, Tooltip, Alert, Snackbar,
} from '@mui/material';
import { Megaphone, Plus, Trash2, Globe, Building2, Clock } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { announcementsApi } from '../services/api';
import { departmentsApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';

const CAN_POST = ['SUPER_ADMIN', 'HR_MANAGER'];

interface Announcement {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  sender: { firstName: string; lastName: string; jobTitle: string; avatar?: string };
  targetDepartment: { name: string } | null;
}

export default function Announcements() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { mode } = useThemeMode();
  const canPost = CAN_POST.includes(user?.role ?? '');

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [snack, setSnack] = useState<{ open: boolean; msg: string; sev: 'success' | 'error' }>({ open: false, msg: '', sev: 'success' });

  const [form, setForm] = useState({ title: '', content: '', targetDepartmentId: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await announcementsApi.getAll();
      setAnnouncements(data);
    } catch { /* silent */ }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    if (canPost) {
      departmentsApi.getAll().then(setDepartments).catch(() => {});
    }
  }, [load, canPost]);

  const openModal = () => {
    setForm({ title: '', content: '', targetDepartmentId: '' });
    setModalOpen(true);
  };

  const handlePost = async () => {
    if (!form.title.trim() || !form.content.trim()) return;
    setSaving(true);
    try {
      await announcementsApi.create({
        title: form.title.trim(),
        content: form.content.trim(),
        targetDepartmentId: form.targetDepartmentId || null,
      });
      setModalOpen(false);
      setSnack({ open: true, msg: 'Announcement posted successfully!', sev: 'success' });
      load();
    } catch {
      setSnack({ open: true, msg: 'Failed to post announcement.', sev: 'error' });
    }
    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    try {
      await announcementsApi.delete(id);
      setAnnouncements(prev => prev.filter(a => a.id !== id));
      setSnack({ open: true, msg: 'Announcement deleted.', sev: 'success' });
    } catch {
      setSnack({ open: true, msg: 'Failed to delete.', sev: 'error' });
    }
  };

  const cardBg = mode === 'light' ? 'rgba(255,255,255,0.8)' : 'rgba(30,41,59,0.8)';
  const headerBg = mode === 'light'
    ? 'linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%)'
    : 'linear-gradient(135deg, #020617 0%, #0f172a 100%)';

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      {/* ── Page Header ── */}
      <Box sx={{
        borderRadius: 4, mb: 3, p: 3,
        background: headerBg,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2,
      }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box sx={{ width: 48, height: 48, borderRadius: 3, bgcolor: 'rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Megaphone size={26} color="#fff" />
          </Box>
          <Box>
            <Typography variant="h5" fontWeight={800} color="white">{t('announcements')}</Typography>
            <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.6)', mt: 0.25 }}>
              {announcements.length} {announcements.length === 1 ? 'announcement' : 'announcements'}
            </Typography>
          </Box>
        </Box>
        {canPost && (
          <Button
            variant="contained"
            startIcon={<Plus size={18} />}
            onClick={openModal}
            sx={{ borderRadius: 2, fontWeight: 700, bgcolor: 'white', color: '#0f172a', '&:hover': { bgcolor: '#f1f5f9' } }}
          >
            {t('newAnnouncement')}
          </Button>
        )}
      </Box>

      {/* ── Feed ── */}
      {loading ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {[1, 2, 3].map(i => (
            <Skeleton key={i} variant="rounded" height={130} sx={{ borderRadius: 3 }} />
          ))}
        </Box>
      ) : announcements.length === 0 ? (
        <Box sx={{ textAlign: 'center', py: 10, color: 'text.secondary' }}>
          <Megaphone size={56} style={{ opacity: 0.15, marginBottom: 12 }} />
          <Typography variant="h6" fontWeight={600}>No announcements yet</Typography>
          <Typography variant="body2" sx={{ mt: 0.5 }}>
            {canPost ? 'Create the first announcement using the button above.' : 'Check back later for updates from HR.'}
          </Typography>
        </Box>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {announcements.map((ann) => {
            const senderName = `${ann.sender.firstName} ${ann.sender.lastName}`;
            const initials = `${ann.sender.firstName[0]}${ann.sender.lastName[0]}`.toUpperCase();
            const ago = formatDistanceToNow(new Date(ann.createdAt), { addSuffix: true });

            return (
              <Card key={ann.id} elevation={0} sx={{
                borderRadius: 3,
                background: cardBg,
                backdropFilter: 'blur(16px)',
                border: '1px solid',
                borderColor: mode === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)',
                transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                '&:hover': { transform: 'translateY(-2px)', boxShadow: mode === 'light' ? '0 8px 32px rgba(0,0,0,0.08)' : '0 8px 32px rgba(0,0,0,0.3)' },
              }}>
                <CardContent sx={{ p: 3 }}>
                  <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 1.5 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                      <Avatar src={ann.sender.avatar || undefined} sx={{ width: 40, height: 40, bgcolor: 'primary.main', fontWeight: 700, fontSize: 14 }}>
                        {!ann.sender.avatar && initials}
                      </Avatar>
                      <Box>
                        <Typography variant="subtitle2" fontWeight={700}>{senderName}</Typography>
                        <Typography variant="caption" color="text.secondary">{ann.sender.jobTitle}</Typography>
                      </Box>
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
                      <Chip
                        size="small"
                        icon={ann.targetDepartment ? <Building2 size={12} /> : <Globe size={12} />}
                        label={ann.targetDepartment ? ann.targetDepartment.name : t('allStaff')}
                        sx={{
                          fontSize: 11, fontWeight: 600, height: 22,
                          bgcolor: ann.targetDepartment ? 'rgba(59,130,246,0.1)' : 'rgba(16,185,129,0.1)',
                          color: ann.targetDepartment ? '#3b82f6' : '#10b981',
                          border: '1px solid',
                          borderColor: ann.targetDepartment ? 'rgba(59,130,246,0.2)' : 'rgba(16,185,129,0.2)',
                        }}
                      />
                      {canPost && (
                        <Tooltip title="Delete announcement">
                          <IconButton size="small" onClick={() => handleDelete(ann.id)} sx={{ color: 'error.main', '&:hover': { bgcolor: 'rgba(239,68,68,0.08)' } }}>
                            <Trash2 size={16} />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Box>
                  </Box>

                  <Typography variant="h6" fontWeight={700} sx={{ mb: 1, fontSize: '1rem' }}>{ann.title}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                    {ann.content}
                  </Typography>

                  <Divider sx={{ my: 1.5, opacity: 0.5 }} />
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'text.secondary' }}>
                    <Clock size={12} />
                    <Typography variant="caption">{ago}</Typography>
                  </Box>
                </CardContent>
              </Card>
            );
          })}
        </Box>
      )}

      {/* ── New Announcement Modal ── */}
      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} maxWidth="sm" fullWidth
        PaperProps={{ sx: { borderRadius: 3, background: mode === 'light' ? 'rgba(255,255,255,0.98)' : 'rgba(15,23,42,0.98)', backdropFilter: 'blur(24px)' } }}>
        <DialogTitle sx={{ pb: 1, fontWeight: 800 }}>{t('newAnnouncement')}</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
            <TextField
              label={t('announcementTitle')}
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              fullWidth
              required
              inputProps={{ maxLength: 120 }}
            />
            <TextField
              label={t('announcementContent')}
              value={form.content}
              onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
              fullWidth
              required
              multiline
              rows={5}
            />
            <FormControl fullWidth>
              <InputLabel>{t('targetAudience')}</InputLabel>
              <Select
                value={form.targetDepartmentId}
                label={t('targetAudience')}
                onChange={e => setForm(f => ({ ...f, targetDepartmentId: e.target.value }))}
              >
                <MenuItem value="">{t('broadcastAll')}</MenuItem>
                {departments.map(dep => (
                  <MenuItem key={dep.id} value={dep.id}>{dep.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button onClick={() => setModalOpen(false)} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handlePost}
            disabled={saving || !form.title.trim() || !form.content.trim()}
            sx={{ borderRadius: 2, fontWeight: 700, px: 3 }}
          >
            {saving ? 'Posting...' : 'Post Announcement'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Snackbar ── */}
      <Snackbar open={snack.open} autoHideDuration={4000} onClose={() => setSnack(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity={snack.sev} sx={{ width: '100%' }}>{snack.msg}</Alert>
      </Snackbar>
    </Box>
  );
}
