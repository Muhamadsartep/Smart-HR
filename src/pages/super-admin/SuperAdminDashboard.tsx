import React, { useEffect, useState } from 'react';
import {
  Box, Typography, Switch, Button, Dialog, DialogTitle,
  DialogContent, DialogContentText, DialogActions, CircularProgress,
  Alert, Chip,
} from '@mui/material';
import { Power, AlertTriangle, ShieldCheck, LogOut } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { systemApi } from '../../services/api';
import { maintenanceStore } from '../../services/maintenanceStore';
import { useNavigate } from 'react-router-dom';

const INK    = '#0A0A0B';
const INK_2  = '#111114';
const GOLD   = '#D4AF37';
const DANGER = '#dc2626';
const DANGER_SOFT = 'rgba(220,38,38,0.12)';

export default function SuperAdminDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [enabled, setEnabled]   = useState(false);
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [confirm, setConfirm]   = useState(false);
  const [error, setError]       = useState('');

  // Initial fetch of current state
  useEffect(() => {
    (async () => {
      try {
        const r = await systemApi.getMaintenance();
        setEnabled(!!r.enabled);
      } catch (e: any) {
        setError(e?.message || 'Failed to load system state');
      } finally { setLoading(false); }
    })();
  }, []);

  // Toggle handler — opens confirmation when activating, fires immediately when deactivating
  const handleToggleClick = () => {
    if (enabled) {
      // Deactivating is safe / always allowed without confirmation
      void doToggle(false);
    } else {
      setConfirm(true);
    }
  };

  const doToggle = async (next: boolean) => {
    setSaving(true); setError('');
    try {
      const r = await systemApi.setMaintenance(next);
      setEnabled(!!r.enabled);
      // Keep the global gate in sync immediately so other open tabs/users
      // don't have to wait for the 30s poll to learn the new state.
      maintenanceStore.set(!!r.enabled);
    } catch (e: any) {
      setError(e?.message || 'Failed to toggle');
    } finally {
      setSaving(false);
      setConfirm(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/super-admin', { replace: true });
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: INK,
        color: '#fff',
        p: { xs: 2, sm: 4 },
        background: `radial-gradient(1200px 600px at 50% -10%, rgba(212,175,55,0.10) 0%, transparent 60%), ${INK}`,
      }}
    >
      {/* Header */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', maxWidth: 1100, mx: 'auto', mb: 4 }}>
        <Box>
          <Typography sx={{ fontSize: 11, letterSpacing: 3, color: GOLD, fontWeight: 700, textTransform: 'uppercase' }}>
            High Q · Master Console
          </Typography>
          <Typography sx={{ fontSize: 26, fontWeight: 800, mt: 0.5 }}>Super Admin Dashboard</Typography>
          <Typography sx={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', mt: 0.5 }}>
            Signed in as <Box component="span" sx={{ color: GOLD }}>{user?.email}</Box>
          </Typography>
        </Box>
        <Button
          onClick={handleLogout}
          startIcon={<LogOut size={16} />}
          sx={{
            color: 'rgba(255,255,255,0.7)',
            border: '1px solid rgba(255,255,255,0.15)',
            textTransform: 'none',
            '&:hover': { borderColor: GOLD, color: GOLD },
          }}
        >
          Sign out
        </Button>
      </Box>

      {/* Kill switch card */}
      <Box sx={{ maxWidth: 1100, mx: 'auto' }}>
        <Box
          sx={{
            position: 'relative',
            borderRadius: 3,
            p: { xs: 3, sm: 4 },
            border: `1px solid ${enabled ? DANGER : 'rgba(220,38,38,0.4)'}`,
            bgcolor: INK_2,
            boxShadow: enabled
              ? `0 0 0 1px ${DANGER}, 0 0 60px rgba(220,38,38,0.35)`
              : `0 0 0 1px rgba(220,38,38,0.15), 0 25px 50px -12px rgba(0,0,0,0.6)`,
            overflow: 'hidden',
            transition: 'box-shadow 200ms ease',
          }}
        >
          {/* Diagonal hazard stripes when active */}
          {enabled && (
            <Box
              aria-hidden
              sx={{
                position: 'absolute', inset: 0, opacity: 0.08, pointerEvents: 'none',
                backgroundImage: `repeating-linear-gradient(45deg, ${DANGER} 0 16px, transparent 16px 32px)`,
              }}
            />
          )}

          <Box sx={{ position: 'relative', display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 3, alignItems: { xs: 'flex-start', md: 'center' }, justifyContent: 'space-between' }}>
            <Box sx={{ display: 'flex', gap: 2.5, alignItems: 'flex-start' }}>
              <Box
                sx={{
                  width: 64, height: 64, borderRadius: 2,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  bgcolor: enabled ? DANGER : DANGER_SOFT,
                  color: enabled ? '#fff' : DANGER,
                  flexShrink: 0,
                }}
              >
                <Power size={32} strokeWidth={2.4} />
              </Box>

              <Box dir="rtl">
                <Typography sx={{ fontFamily: 'Vazirmatn, sans-serif', fontSize: 22, fontWeight: 800, lineHeight: 1.3 }}>
                  کۆنترۆڵی وەستاندنی سیستەم
                </Typography>
                <Typography sx={{ fontFamily: 'Vazirmatn, sans-serif', fontSize: 13, color: 'rgba(255,255,255,0.6)', mt: 0.5, lineHeight: 1.7, maxWidth: 540 }}>
                  بە کلیک لەسەر ئەم دوگمە، هەموو بەکارهێنەران لە سیستەم دەربازدەکرێن و دەستپێگەیشتن وەستاو دەبێت. تەنها سوپەر ئەدمین دەتوانێت بەکاری بهێنێت.
                </Typography>
                <Box sx={{ mt: 1.5 }}>
                  {enabled ? (
                    <Chip
                      label="SYSTEM HALTED"
                      size="small"
                      sx={{ bgcolor: DANGER, color: '#fff', fontWeight: 700, letterSpacing: 1 }}
                    />
                  ) : (
                    <Chip
                      icon={<ShieldCheck size={14} />}
                      label="SYSTEM OPERATIONAL"
                      size="small"
                      sx={{ bgcolor: 'rgba(34,197,94,0.18)', color: '#86efac', fontWeight: 700, letterSpacing: 1, '& .MuiChip-icon': { color: '#86efac' } }}
                    />
                  )}
                </Box>
              </Box>
            </Box>

            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, minWidth: 180 }}>
              {loading ? (
                <CircularProgress size={28} sx={{ color: GOLD }} />
              ) : (
                <>
                  <Switch
                    checked={enabled}
                    onChange={handleToggleClick}
                    disabled={saving}
                    sx={{
                      transform: 'scale(1.6)',
                      '& .MuiSwitch-switchBase.Mui-checked':            { color: '#fff' },
                      '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: `${DANGER} !important`, opacity: 1 },
                      '& .MuiSwitch-track': { bgcolor: 'rgba(255,255,255,0.2)' },
                    }}
                  />
                  <Typography sx={{ fontSize: 12, color: enabled ? DANGER : 'rgba(255,255,255,0.5)', fontWeight: 700, letterSpacing: 1 }}>
                    {saving ? 'SAVING…' : (enabled ? 'TURN OFF TO RESUME' : 'ACTIVATE KILL SWITCH')}
                  </Typography>
                </>
              )}
            </Box>
          </Box>
        </Box>

        {error && (
          <Alert severity="error" sx={{ mt: 3, bgcolor: DANGER_SOFT, color: '#fecaca', border: `1px solid ${DANGER}` }}>
            {error}
          </Alert>
        )}
      </Box>

      {/* Confirmation dialog */}
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        PaperProps={{
          sx: { bgcolor: INK_2, color: '#fff', border: `1px solid ${DANGER}`, borderRadius: 3, maxWidth: 460 },
        }}
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, color: DANGER, fontWeight: 800 }}>
          <AlertTriangle size={22} />
          Activate Kill Switch?
        </DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ color: 'rgba(255,255,255,0.75)', fontSize: 14, lineHeight: 1.7 }}>
            This will immediately freeze the entire system. All users — staff, HR, and admins of every tenant — will be signed out and shown the maintenance screen until you turn it off again.
          </DialogContentText>
          <Box dir="rtl" sx={{ mt: 2, p: 2, borderRadius: 1.5, bgcolor: DANGER_SOFT, border: `1px solid ${DANGER}` }}>
            <Typography sx={{ fontFamily: 'Vazirmatn, sans-serif', fontSize: 13, color: '#fecaca' }}>
              هەموو بەکارهێنەرانی سیستەم ڕاگیراو دەبن. تەنها تۆ ئەدمین دەتوانیت بەردەوام بیت.
            </Typography>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setConfirm(false)} sx={{ color: 'rgba(255,255,255,0.6)', textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            onClick={() => doToggle(true)}
            disabled={saving}
            variant="contained"
            startIcon={<Power size={16} />}
            sx={{
              bgcolor: DANGER,
              textTransform: 'none', fontWeight: 700,
              '&:hover': { bgcolor: '#b91c1c' },
            }}
          >
            {saving ? 'Halting…' : 'Yes, halt the system'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
