import React from 'react';
import { Box, Typography, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useThemeMode } from '../contexts/ThemeContext';

export default function AccessDenied() {
  const navigate = useNavigate();
  const { mode } = useThemeMode();
  const isDark = mode === 'dark';

  return (
    <Box sx={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '70vh',
      textAlign: 'center',
      px: 3,
      gap: 3,
    }}>
      <Box sx={{
        width: 96,
        height: 96,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: isDark
          ? 'linear-gradient(135deg, rgba(239,68,68,0.20) 0%, rgba(220,38,38,0.10) 100%)'
          : 'linear-gradient(135deg, rgba(239,68,68,0.12) 0%, rgba(254,202,202,0.60) 100%)',
        boxShadow: isDark
          ? '0 0 0 16px rgba(239,68,68,0.06)'
          : '0 0 0 16px rgba(239,68,68,0.05)',
        mb: 1,
      }}>
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none"
          stroke={isDark ? '#F87171' : '#EF4444'}
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
          <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
        </svg>
      </Box>

      <Box>
        <Typography
          sx={{
            fontSize: { xs: 64, md: 96 },
            fontWeight: 900,
            lineHeight: 1,
            background: isDark
              ? 'linear-gradient(135deg, #F87171, #DC2626)'
              : 'linear-gradient(135deg, #EF4444, #B91C1C)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            mb: 1,
          }}
        >
          403
        </Typography>

        <Typography variant="h5" sx={{ fontWeight: 800, color: 'text.primary', mb: 1 }}>
          دەسەڵاتت نییە
        </Typography>

        <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 420, lineHeight: 1.7 }}>
          دەسەڵاتت نییە بۆ بینینی ئەم پەڕەیە. تکایە پەیوەندی بکە بە بەڕێوەبەری سیستەم بۆ داواکردنی دەسترسی.
        </Typography>
      </Box>

      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Button
          variant="contained"
          onClick={() => navigate('/')}
          sx={{
            borderRadius: 2.5,
            fontWeight: 700,
            px: 4,
            py: 1.25,
            background: 'linear-gradient(135deg, #6366F1 0%, #4F46E5 100%)',
            boxShadow: '0 4px 16px rgba(99,102,241,0.30)',
            '&:hover': {
              background: 'linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)',
            },
          }}
        >
          گەڕانەوە بۆ داشبۆرد
        </Button>

        <Button
          variant="outlined"
          onClick={() => navigate(-1)}
          sx={{ borderRadius: 2.5, fontWeight: 600, px: 3, py: 1.25 }}
        >
          گەڕانەوە
        </Button>
      </Box>
    </Box>
  );
}
