import React from 'react';
import { Box, Typography, Button, Paper } from '@mui/material';
import { LockKeyhole, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useThemeMode } from '../contexts/ThemeContext';

export default function NotSubscribed() {
  const navigate = useNavigate();
  const { mode } = useThemeMode();
  const isDark = mode === 'dark';

  return (
    <Box
      sx={{
        minHeight: '70vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 3,
      }}
    >
      <Paper
        elevation={0}
        sx={{
          maxWidth: 480,
          width: '100%',
          textAlign: 'center',
          p: { xs: 4, sm: 6 },
          borderRadius: 4,
          border: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB'}`,
          background: isDark ? '#111318' : '#FFFFFF',
        }}
      >
        <Box
          sx={{
            width: 72,
            height: 72,
            borderRadius: '20px',
            bgcolor: isDark ? 'rgba(239,68,68,0.12)' : '#FEF2F2',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            mx: 'auto',
            mb: 3,
          }}
        >
          <LockKeyhole size={32} color="#EF4444" strokeWidth={1.8} />
        </Box>

        <Typography
          variant="h5"
          sx={{ fontWeight: 800, color: isDark ? '#F1F5F9' : '#111827', mb: 1 }}
        >
          Module Not Available
        </Typography>

        <Typography
          variant="body1"
          color="text.secondary"
          sx={{ mb: 1, lineHeight: 1.7 }}
        >
          This module is not included in your organisation's current subscription plan.
        </Typography>

        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mb: 4, fontSize: '0.82rem' }}
        >
          Please contact your platform administrator to enable access to this feature.
        </Typography>

        <Button
          variant="outlined"
          startIcon={<ArrowLeft size={16} />}
          onClick={() => navigate('/')}
          sx={{
            borderRadius: 2,
            fontWeight: 600,
            textTransform: 'none',
            borderColor: isDark ? 'rgba(255,255,255,0.2)' : '#E5E7EB',
            color: isDark ? '#94A3B8' : '#374151',
            '&:hover': {
              borderColor: isDark ? 'rgba(255,255,255,0.35)' : '#9CA3AF',
              background: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB',
            },
          }}
        >
          Back to Dashboard
        </Button>
      </Paper>
    </Box>
  );
}
