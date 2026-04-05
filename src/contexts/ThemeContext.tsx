import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { createTheme, ThemeProvider as MuiThemeProvider } from '@mui/material/styles';
import { CacheProvider } from '@emotion/react';
import createCache from '@emotion/cache';
import rtlPlugin from 'stylis-plugin-rtl';
import { prefixer } from 'stylis';
import { useLanguage } from './LanguageContext';

type ThemeMode = 'light' | 'dark';
type PrimaryColor = 'blue' | 'emerald' | 'violet' | 'amber' | 'rose';

interface ThemeContextType {
  mode: ThemeMode;
  primaryColor: PrimaryColor;
  toggleTheme: () => void;
  setPrimaryColor: (color: PrimaryColor) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const colorMap = {
  blue:    { light: '#111827', dark: '#6366F1' },
  emerald: { light: '#111827', dark: '#10B981' },
  violet:  { light: '#111827', dark: '#8B5CF6' },
  amber:   { light: '#111827', dark: '#F59E0B' },
  rose:    { light: '#111827', dark: '#F43F5E' },
};

export const useThemeMode = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useThemeMode must be used within a ThemeModeProvider');
  return context;
};

const rtlCache = createCache({
  key: 'muirtl',
  stylisPlugins: [prefixer, rtlPlugin],
});

const ltrCache = createCache({
  key: 'muiltr',
  stylisPlugins: [prefixer],
});

export const ThemeModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isRTL } = useLanguage();

  const [mode, setMode] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('theme-mode');
    return (saved as ThemeMode) || 'light';
  });

  const [primaryColor, setPrimaryColorState] = useState<PrimaryColor>(() => {
    const saved = localStorage.getItem('theme-color');
    return (saved as PrimaryColor) || 'blue';
  });

  const toggleTheme = () => setMode(prev => prev === 'light' ? 'dark' : 'light');

  const setPrimaryColor = (color: PrimaryColor) => {
    setPrimaryColorState(color);
    localStorage.setItem('theme-color', color);
  };

  useEffect(() => {
    localStorage.setItem('theme-mode', mode);
    const root = window.document.documentElement;
    root.classList.toggle('dark', mode === 'dark');
    root.style.setProperty('--glass-bg',
      mode === 'light' ? '#FFFFFF' : 'rgba(15,23,42,0.95)'
    );
    root.style.setProperty('--glass-border',
      mode === 'light' ? '#E5E7EB' : 'rgba(255,255,255,0.06)'
    );
  }, [mode]);

  const theme = useMemo(() => {
    const isDark = mode === 'dark';
    const colors = colorMap[primaryColor];
    const accent = isDark ? colors.dark : colors.light;

    const bgDefault   = isDark ? '#09090B' : '#F9FAFB';
    const bgPaper     = isDark ? '#111318' : '#FFFFFF';
    const borderColor = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';

    const microShadow = '0 1px 2px rgba(0,0,0,0.05)';
    const popoverShadow = isDark
      ? '0 8px 30px rgba(0,0,0,0.5)'
      : '0 4px 20px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)';

    return createTheme({
      direction: isRTL ? 'rtl' : 'ltr',
      palette: {
        mode,
        primary: {
          main: accent,
          contrastText: '#ffffff',
        },
        secondary: { main: isDark ? '#818CF8' : '#6366F1' },
        background: { default: bgDefault, paper: bgPaper },
        text: {
          primary:   isDark ? '#F1F5F9' : '#111827',
          secondary: isDark ? '#94A3B8' : '#6B7280',
        },
        success: { main: '#10B981' },
        warning: { main: '#F59E0B' },
        error:   { main: '#EF4444' },
        divider: borderColor,
        grey: isDark
          ? { 50:'#18181B',100:'#27272A',200:'#3F3F46',300:'#52525B',400:'#71717A',500:'#A1A1AA',600:'#D4D4D8',700:'#E4E4E7',800:'#F4F4F5',900:'#FAFAFA' }
          : { 50:'#F9FAFB',100:'#F3F4F6',200:'#E5E7EB',300:'#D1D5DB',400:'#9CA3AF',500:'#6B7280',600:'#4B5563',700:'#374151',800:'#1F2937',900:'#111827' },
      },

      typography: {
        fontFamily: '"Inter", "Vazirmatn", "system-ui", sans-serif',
        h1: { fontWeight: 700, letterSpacing: '-0.025em', color: isDark ? '#F8FAFC' : '#111827' },
        h2: { fontWeight: 700, letterSpacing: '-0.025em', color: isDark ? '#F8FAFC' : '#111827' },
        h3: { fontWeight: 600, letterSpacing: '-0.02em', color: isDark ? '#F1F5F9' : '#111827' },
        h4: { fontWeight: 600, letterSpacing: '-0.015em', color: isDark ? '#F1F5F9' : '#111827' },
        h5: { fontWeight: 600, letterSpacing: '-0.01em' },
        h6: { fontWeight: 600, letterSpacing: '-0.01em' },
        subtitle1: { fontWeight: 500, color: isDark ? '#94A3B8' : '#6B7280' },
        subtitle2: { fontWeight: 500, color: isDark ? '#94A3B8' : '#6B7280' },
        body1: { color: isDark ? '#E2E8F0' : '#374151' },
        body2: { color: isDark ? '#94A3B8' : '#6B7280' },
        button: { textTransform: 'none', fontWeight: 600 },
      },

      shape: { borderRadius: 8 },

      components: {
        MuiCssBaseline: {
          styleOverrides: {
            body: {
              backgroundColor: bgDefault,
              color: isDark ? '#F1F5F9' : '#111827',
              WebkitFontSmoothing: 'antialiased',
              MozOsxFontSmoothing: 'grayscale',
            },
            '::-webkit-scrollbar': { width: 6, height: 6 },
            '::-webkit-scrollbar-track': { background: 'transparent' },
            '::-webkit-scrollbar-thumb': {
              background: isDark ? 'rgba(255,255,255,0.1)' : '#D1D5DB',
              borderRadius: 99,
            },
            '::-webkit-scrollbar-thumb:hover': {
              background: isDark ? 'rgba(255,255,255,0.2)' : '#9CA3AF',
            },
          },
        },

        MuiButton: {
          styleOverrides: {
            root: {
              borderRadius: 8,
              padding: '8px 18px',
              boxShadow: 'none',
              fontWeight: 600,
              fontSize: '0.8125rem',
              transition: 'all 0.15s ease',
              '&:hover': { boxShadow: 'none' },
              '&:active': { transform: 'scale(0.98)' },
            },
            containedPrimary: {
              background: '#111827',
              color: '#ffffff',
              '&:hover': {
                background: '#1F2937',
              },
            },
            outlined: {
              borderColor: borderColor,
              background: '#FFFFFF',
              color: isDark ? '#F1F5F9' : '#374151',
              '&:hover': {
                background: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB',
                borderColor: isDark ? 'rgba(255,255,255,0.15)' : '#D1D5DB',
              },
            },
            text: {
              color: isDark ? '#94A3B8' : '#6B7280',
              '&:hover': {
                background: isDark ? 'rgba(255,255,255,0.06)' : '#F3F4F6',
                color: isDark ? '#F1F5F9' : '#111827',
              },
            },
          },
        },

        MuiCard: {
          styleOverrides: {
            root: {
              borderRadius: 12,
              background: bgPaper,
              border: `1px solid ${borderColor}`,
              boxShadow: microShadow,
              backgroundImage: 'none',
              transition: 'border-color 0.15s ease',
              '&:hover': {
                borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#D1D5DB',
              },
            },
          },
        },

        MuiPaper: {
          styleOverrides: {
            root: {
              backgroundImage: 'none',
              background: bgPaper,
            },
            elevation0: {
              boxShadow: 'none',
              background: 'transparent',
            },
            elevation1: {
              boxShadow: microShadow,
              border: `1px solid ${borderColor}`,
            },
            elevation2: {
              boxShadow: microShadow,
              border: `1px solid ${borderColor}`,
            },
            elevation3: {
              boxShadow: microShadow,
              border: `1px solid ${borderColor}`,
            },
          },
        },

        MuiDialog: {
          styleOverrides: {
            paper: {
              borderRadius: 12,
              background: bgPaper,
              border: `1px solid ${borderColor}`,
              boxShadow: popoverShadow,
            },
            backdrop: {
              backgroundColor: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.3)',
            },
          },
        },

        MuiBackdrop: {
          styleOverrides: {
            root: {
              backgroundColor: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.3)',
            },
          },
        },

        MuiTableContainer: {
          styleOverrides: {
            root: {
              borderRadius: 12,
              border: `1px solid ${borderColor}`,
              boxShadow: 'none',
              overflow: 'hidden',
              background: bgPaper,
            },
          },
        },

        MuiTable: {
          styleOverrides: {
            root: {
              borderCollapse: 'separate',
              borderSpacing: 0,
            },
          },
        },

        MuiTableCell: {
          styleOverrides: {
            root: {
              borderBottom: `1px solid ${borderColor}`,
              borderRight: 'none',
              borderLeft: 'none',
              padding: '12px 20px',
              color: isDark ? '#E2E8F0' : '#374151',
              textAlign: 'right',
              fontSize: '0.8125rem',
            },
            head: {
              fontWeight: 600,
              fontSize: '0.75rem',
              color: isDark ? '#64748B' : '#6B7280',
              backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'transparent',
              textTransform: 'none',
              letterSpacing: '0',
              borderBottom: `1px solid ${borderColor}`,
              textAlign: 'right',
            },
          },
        },

        MuiTableRow: {
          styleOverrides: {
            root: {
              transition: 'background-color 0.1s ease',
              '&:last-child td': { borderBottom: 0 },
              '&:hover': {
                backgroundColor: isDark ? 'rgba(255,255,255,0.02)' : '#F9FAFB',
              },
              '&.MuiTableRow-head:hover': {
                backgroundColor: 'transparent',
              },
            },
          },
        },

        MuiTextField: {
          defaultProps: { variant: 'outlined', size: 'small' },
          styleOverrides: {
            root: {
              '& .MuiOutlinedInput-root': {
                borderRadius: 8,
                background: isDark ? 'rgba(255,255,255,0.04)' : '#FFFFFF',
                transition: 'all 0.15s ease',
                '& fieldset': { borderColor },
                '&:hover fieldset': {
                  borderColor: isDark ? 'rgba(255,255,255,0.15)' : '#D1D5DB',
                },
                '&.Mui-focused': {
                  background: isDark ? 'rgba(255,255,255,0.06)' : '#FFFFFF',
                  '& fieldset': { borderColor: '#111827', borderWidth: '1.5px' },
                },
              },
              '& .MuiInputLabel-root': {
                color: isDark ? '#64748B' : '#9CA3AF',
                '&.Mui-focused': { color: '#111827' },
              },
            },
          },
        },

        MuiSelect: {
          styleOverrides: {
            outlined: { borderRadius: 8 },
          },
        },

        MuiChip: {
          styleOverrides: {
            root: {
              borderRadius: 999,
              fontWeight: 500,
              fontSize: '0.75rem',
              height: 24,
            },
            colorSuccess: {
              backgroundColor: isDark ? 'rgba(16,185,129,0.15)' : '#DCFCE7',
              color: isDark ? '#34D399' : '#166534',
            },
            colorWarning: {
              backgroundColor: isDark ? 'rgba(245,158,11,0.15)' : '#FEF3C7',
              color: isDark ? '#FCD34D' : '#92400E',
            },
            colorError: {
              backgroundColor: isDark ? 'rgba(239,68,68,0.15)' : '#FEE2E2',
              color: isDark ? '#FC8181' : '#991B1B',
            },
            colorInfo: {
              backgroundColor: isDark ? 'rgba(59,130,246,0.15)' : '#DBEAFE',
              color: isDark ? '#93C5FD' : '#1E40AF',
            },
          },
        },

        MuiAvatar: {
          styleOverrides: {
            root: {
              border: 'none',
              boxShadow: 'none',
            },
          },
        },

        MuiTooltip: {
          styleOverrides: {
            tooltip: {
              borderRadius: 6,
              fontSize: '0.75rem',
              fontWeight: 500,
              backgroundColor: '#111827',
              boxShadow: microShadow,
            },
            arrow: { color: '#111827' },
          },
        },

        MuiPopover: {
          styleOverrides: {
            paper: {
              borderRadius: 12,
              background: bgPaper,
              border: `1px solid ${borderColor}`,
              boxShadow: popoverShadow,
            },
          },
        },

        MuiListItemButton: {
          styleOverrides: {
            root: {
              borderRadius: 8,
              transition: 'all 0.1s ease',
            },
          },
        },

        MuiAlert: {
          styleOverrides: {
            root: {
              borderRadius: 8,
              border: '1px solid',
              fontWeight: 500,
            },
            standardSuccess: {
              borderColor: '#BBF7D0',
              backgroundColor: isDark ? 'rgba(16,185,129,0.1)' : '#F0FDF4',
              color: isDark ? '#34D399' : '#166534',
            },
            standardError: {
              borderColor: '#FECACA',
              backgroundColor: isDark ? 'rgba(239,68,68,0.1)' : '#FEF2F2',
              color: isDark ? '#FC8181' : '#991B1B',
            },
            standardWarning: {
              borderColor: '#FDE68A',
              backgroundColor: isDark ? 'rgba(245,158,11,0.1)' : '#FFFBEB',
              color: isDark ? '#FCD34D' : '#92400E',
            },
            standardInfo: {
              borderColor: '#BFDBFE',
              backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#EFF6FF',
              color: isDark ? '#93C5FD' : '#1E40AF',
            },
          },
        },

        MuiDivider: {
          styleOverrides: {
            root: { borderColor },
          },
        },

        MuiLinearProgress: {
          styleOverrides: {
            root: {
              borderRadius: 99,
              backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB',
              height: 6,
            },
            bar: { borderRadius: 99 },
          },
        },
      },
    });
  }, [mode, primaryColor, isRTL]);

  return (
    <ThemeContext.Provider value={{ mode, primaryColor, toggleTheme, setPrimaryColor }}>
      <CacheProvider value={isRTL ? rtlCache : ltrCache}>
        <MuiThemeProvider theme={theme}>
          {children}
        </MuiThemeProvider>
      </CacheProvider>
    </ThemeContext.Provider>
  );
};
