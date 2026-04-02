import { createTheme } from '@mui/material/styles';

export const theme = createTheme({
  palette: {
    primary: {
      main: '#0F172A',
      light: '#1E293B',
      dark: '#020617',
      contrastText: '#ffffff',
    },
    secondary: {
      main: '#64748B',
      light: '#94A3B8',
      dark: '#475569',
      contrastText: '#ffffff',
    },
    background: {
      default: '#F8FAFC',
      paper: '#FFFFFF',
    },
    text: {
      primary: '#0F172A',
      secondary: '#64748B',
    },
    success: {
      main: '#059669',
      light: '#ECFDF5',
      dark: '#047857',
      contrastText: '#065F46',
    },
    warning: {
      main: '#D97706',
      light: '#FFFBEB',
      dark: '#B45309',
      contrastText: '#92400E',
    },
    error: {
      main: '#E11D48',
      light: '#FFF1F2',
      dark: '#BE123C',
      contrastText: '#9F1239',
    },
    info: {
      main: '#2563EB',
      light: '#EFF6FF',
      dark: '#1D4ED8',
      contrastText: '#1E40AF',
    },
    divider: 'rgba(15, 23, 42, 0.08)',
  },
  typography: {
    fontFamily: '"Inter", "system-ui", sans-serif',
    h1: { fontWeight: 800, letterSpacing: '-0.03em', color: '#0F172A' },
    h2: { fontWeight: 800, letterSpacing: '-0.025em', color: '#0F172A' },
    h3: { fontWeight: 700, letterSpacing: '-0.02em', color: '#0F172A' },
    h4: { fontWeight: 700, letterSpacing: '-0.02em', color: '#0F172A' },
    h5: { fontWeight: 700, letterSpacing: '-0.015em', color: '#0F172A' },
    h6: { fontWeight: 700, letterSpacing: '-0.015em', color: '#0F172A' },
    subtitle1: { fontWeight: 600, letterSpacing: '-0.01em' },
    subtitle2: { fontWeight: 600, letterSpacing: '-0.01em' },
    body1: { letterSpacing: '-0.01em', color: '#0F172A' },
    body2: { letterSpacing: '-0.01em', color: '#64748B' },
    button: { textTransform: 'none', fontWeight: 600, letterSpacing: '-0.01em' },
    caption: { color: '#64748B' },
  },
  shape: {
    borderRadius: 12,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: `
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
        body {
          background-color: #F8FAFC;
        }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(15,23,42,0.12); border-radius: 99px; }
        ::-webkit-scrollbar-thumb:hover { background: rgba(15,23,42,0.22); }
      `,
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          padding: '9px 20px',
          boxShadow: 'none',
          transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
          '&:hover': {
            boxShadow: 'none',
            transform: 'translateY(-1px)',
          },
          '&:active': {
            transform: 'translateY(0)',
          },
        },
        containedPrimary: {
          background: 'linear-gradient(160deg, #1E293B 0%, #0F172A 100%)',
          color: '#ffffff',
          boxShadow: '0 1px 3px rgba(15,23,42,0.2), 0 4px 12px rgba(15,23,42,0.08), inset 0 1px 0 rgba(255,255,255,0.08)',
          '&:hover': {
            background: 'linear-gradient(160deg, #334155 0%, #1E293B 100%)',
            boxShadow: '0 4px 16px rgba(15,23,42,0.2), 0 8px 32px rgba(15,23,42,0.08)',
          },
        },
        outlined: {
          borderColor: 'rgba(15,23,42,0.12)',
          color: '#0F172A',
          backgroundColor: '#ffffff',
          boxShadow: '0 1px 3px rgba(15,23,42,0.04)',
          '&:hover': {
            backgroundColor: '#F8FAFC',
            borderColor: 'rgba(15,23,42,0.2)',
            boxShadow: '0 4px 12px rgba(15,23,42,0.06)',
          },
        },
        text: {
          color: '#64748B',
          '&:hover': {
            backgroundColor: 'rgba(15,23,42,0.04)',
            color: '#0F172A',
          },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 20,
          boxShadow: '0 1px 3px rgba(15,23,42,0.04), 0 8px 24px rgba(15,23,42,0.04)',
          border: '1px solid rgba(15,23,42,0.07)',
          backgroundImage: 'none',
          transition: 'box-shadow 0.3s ease, transform 0.3s ease',
          '&:hover': {
            boxShadow: '0 4px 12px rgba(15,23,42,0.06), 0 20px 40px rgba(15,23,42,0.06)',
            transform: 'translateY(-2px)',
          },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
        elevation0: {
          boxShadow: 'none',
        },
        elevation1: {
          boxShadow: '0 1px 3px rgba(15,23,42,0.04), 0 8px 24px rgba(15,23,42,0.04)',
          border: '1px solid rgba(15,23,42,0.07)',
        },
        elevation2: {
          boxShadow: '0 4px 12px rgba(15,23,42,0.06), 0 16px 40px rgba(15,23,42,0.05)',
          border: '1px solid rgba(15,23,42,0.07)',
        },
        elevation3: {
          boxShadow: '0 8px 24px rgba(15,23,42,0.08), 0 24px 48px rgba(15,23,42,0.06)',
        },
        elevation4: {
          boxShadow: '0 12px 32px rgba(15,23,42,0.10), 0 32px 64px rgba(15,23,42,0.07)',
        },
      },
    },
    MuiTable: {
      styleOverrides: {
        root: { borderCollapse: 'collapse' },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderBottom: '1px solid rgba(15,23,42,0.06)',
          padding: '14px 16px',
          color: '#0F172A',
        },
        head: {
          fontWeight: 600,
          fontSize: '0.75rem',
          color: '#64748B',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          backgroundColor: '#F8FAFC',
          borderBottom: '1px solid rgba(15,23,42,0.08)',
        },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          transition: 'background-color 0.2s ease',
          '&:hover': {
            backgroundColor: 'rgba(15,23,42,0.02)',
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          fontWeight: 600,
          letterSpacing: '-0.01em',
          fontSize: '0.75rem',
        },
        colorSuccess: {
          backgroundColor: '#ECFDF5',
          color: '#065F46',
          border: '1px solid rgba(5,150,105,0.15)',
        },
        colorWarning: {
          backgroundColor: '#FFFBEB',
          color: '#92400E',
          border: '1px solid rgba(217,119,6,0.15)',
        },
        colorError: {
          backgroundColor: '#FFF1F2',
          color: '#9F1239',
          border: '1px solid rgba(225,29,72,0.15)',
        },
        colorInfo: {
          backgroundColor: '#EFF6FF',
          color: '#1E40AF',
          border: '1px solid rgba(37,99,235,0.15)',
        },
      },
    },
    MuiAvatar: {
      styleOverrides: {
        root: {
          border: '2px solid rgba(255,255,255,0.9)',
          boxShadow: '0 0 0 1px rgba(15,23,42,0.08)',
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 24,
          boxShadow: '0 24px 48px rgba(15,23,42,0.16), 0 8px 24px rgba(15,23,42,0.08)',
          border: '1px solid rgba(15,23,42,0.06)',
        },
        backdrop: {
          backdropFilter: 'blur(4px)',
          backgroundColor: 'rgba(15,23,42,0.4)',
        },
      },
    },
    MuiTextField: {
      defaultProps: {
        variant: 'outlined',
        size: 'small',
      },
      styleOverrides: {
        root: {
          '& .MuiOutlinedInput-root': {
            borderRadius: 12,
            backgroundColor: '#ffffff',
            transition: 'all 0.2s ease',
            '& fieldset': {
              borderColor: 'rgba(15,23,42,0.12)',
              transition: 'border-color 0.2s ease',
            },
            '&:hover fieldset': {
              borderColor: 'rgba(15,23,42,0.24)',
            },
            '&.Mui-focused': {
              boxShadow: '0 0 0 3px rgba(37,99,235,0.1)',
              '& fieldset': {
                borderColor: '#2563EB',
                borderWidth: '1.5px',
              },
            },
          },
          '& .MuiInputLabel-root': {
            color: '#94A3B8',
            '&.Mui-focused': { color: '#2563EB' },
          },
        },
      },
    },
    MuiSelect: {
      styleOverrides: {
        outlined: {
          borderRadius: 12,
        },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          borderRadius: 8,
          fontSize: '0.72rem',
          fontWeight: 600,
          backgroundColor: '#0F172A',
          boxShadow: '0 4px 12px rgba(15,23,42,0.2)',
        },
        arrow: {
          color: '#0F172A',
        },
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: {
          borderRadius: 16,
          boxShadow: '0 8px 32px rgba(15,23,42,0.12), 0 24px 48px rgba(15,23,42,0.06)',
          border: '1px solid rgba(15,23,42,0.07)',
        },
      },
    },
    MuiListItemButton: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          transition: 'all 0.2s ease',
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: 14,
          border: '1px solid',
        },
        standardSuccess: {
          borderColor: 'rgba(5,150,105,0.15)',
          backgroundColor: '#ECFDF5',
        },
        standardError: {
          borderColor: 'rgba(225,29,72,0.15)',
          backgroundColor: '#FFF1F2',
        },
        standardWarning: {
          borderColor: 'rgba(217,119,6,0.15)',
          backgroundColor: '#FFFBEB',
        },
        standardInfo: {
          borderColor: 'rgba(37,99,235,0.15)',
          backgroundColor: '#EFF6FF',
        },
      },
    },
    MuiDivider: {
      styleOverrides: {
        root: {
          borderColor: 'rgba(15,23,42,0.07)',
        },
      },
    },
    MuiFormControl: {
      styleOverrides: {
        root: {
          '& .MuiOutlinedInput-root': {
            borderRadius: 12,
          },
        },
      },
    },
  },
});
