import React from 'react';
import { Box, Typography, CircularProgress } from '@mui/material';
import { Wrench } from 'lucide-react';

const INK     = '#0A0A0B';
const INK_2   = '#111114';
const ACCENT  = '#D4AF37';
const SOFT    = 'rgba(212,175,55,0.16)';

/**
 * Full-screen take-over rendered when the kill-switch is on.
 * Mounted from App.tsx outside <BrowserRouter> so it cannot be navigated
 * away from while maintenance is active.
 */
export default function MaintenanceScreen() {
  return (
    <Box
      dir="rtl"
      sx={{
        position: 'fixed', inset: 0, zIndex: 9999,
        bgcolor: INK,
        color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        p: 3,
        background: `radial-gradient(1200px 600px at 50% -10%, ${SOFT} 0%, transparent 60%), radial-gradient(800px 400px at 50% 110%, rgba(212,175,55,0.08) 0%, transparent 60%), ${INK}`,
      }}
    >
      <Box
        aria-hidden
        sx={{
          position: 'absolute', inset: 0,
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
          maskImage: 'radial-gradient(ellipse at center, black 50%, transparent 90%)',
          pointerEvents: 'none',
        }}
      />

      <Box sx={{ position: 'relative', textAlign: 'center', maxWidth: 560 }}>
        <Box
          sx={{
            mx: 'auto', mb: 3,
            width: 96, height: 96, borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: `linear-gradient(135deg, ${ACCENT} 0%, #8a6b1c 100%)`,
            boxShadow: `0 0 50px ${SOFT}`,
          }}
        >
          <Wrench size={44} color={INK} strokeWidth={2.4} />
        </Box>

        <Typography
          sx={{
            fontFamily: 'Vazirmatn, sans-serif',
            fontSize: { xs: 24, sm: 32 },
            fontWeight: 800,
            mb: 1.5,
            color: '#fff',
            lineHeight: 1.3,
          }}
        >
          سیستەم لە کاتی چاکسازیدایە
        </Typography>

        <Typography
          sx={{
            fontFamily: 'Vazirmatn, sans-serif',
            fontSize: { xs: 14, sm: 16 },
            color: 'rgba(255,255,255,0.65)',
            lineHeight: 1.9,
            maxWidth: 480, mx: 'auto',
          }}
        >
          لە پێناو باشترکردنی خزمەتگوزارییەکانمان، لە ئێستادا سیستەمەکە ڕاگیراوە. تکایە کەمێکی تر سەردان بکەرەوە.
        </Typography>

        <Box sx={{ mt: 4, display: 'inline-flex', alignItems: 'center', gap: 1.5 }}>
          <CircularProgress size={16} sx={{ color: ACCENT }} />
          <Typography sx={{ fontFamily: 'Vazirmatn, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.45)', letterSpacing: 1 }}>
            High Q Hospitals · Shahd HR
          </Typography>
        </Box>

        <Box
          sx={{
            mt: 4, p: 2, borderRadius: 2,
            border: '1px solid rgba(212,175,55,0.25)',
            bgcolor: INK_2,
            fontSize: 11,
            color: 'rgba(255,255,255,0.4)',
          }}
        >
          <Box component="a" href="/super-admin" sx={{ color: ACCENT, textDecoration: 'none', fontWeight: 700 }}>
            Super Admin Access
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
