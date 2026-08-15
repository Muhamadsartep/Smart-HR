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

// ── Actual brand colours, not #111827 ────────────────────────────
const colorMap = {
  blue:    { light: '#2563EB', dark: '#6366F1', hover: '#1D4ED8' },
  emerald: { light: '#059669', dark: '#10B981', hover: '#047857' },
  violet:  { light: '#7C3AED', dark: '#8B5CF6', hover: '#6D28D9' },
  amber:   { light: '#D97706', dark: '#F59E0B', hover: '#B45309' },
  rose:    { light: '#E11D48', dark: '#F43F5E', hover: '#BE123C' },
};

export const useThemeMode = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useThemeMode must be used within a ThemeModeProvider');
  return context;
};

const rtlCache = createCache({ key: 'muirtl', stylisPlugins: [prefixer, rtlPlugin] });
const ltrCache = createCache({ key: 'muiltr', stylisPlugins: [prefixer] });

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
    root.style.setProperty('--glass-bg',   mode === 'light' ? '#FFFFFF' : 'rgba(15,23,42,0.95)');
    root.style.setProperty('--glass-border', mode === 'light' ? '#E5E7EB' : 'rgba(255,255,255,0.06)');
  }, [mode]);

  const theme = useMemo(() => {
    const isDark = mode === 'dark';
    const colors = colorMap[primaryColor];
    const accent      = isDark ? colors.dark  : colors.light;
    const accentHover = isDark ? colors.light : colors.hover;

    // ── Palette tokens ────────────────────────────────────────────
    const bgDefault   = isDark ? '#09090B'  : '#E2E8F3';   // blue-gray canvas
    const bgPaper     = isDark ? '#111318'  : '#FFFFFF';
    const borderColor = isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0'; // slate-200

    // ── Shadow scale ── (premium soft-diffused) ───────────────────
    const shadowXs  = isDark ? '0 1px 3px rgba(0,0,0,0.4)'  : '0 2px 8px rgba(2,6,23,0.04)';
    const shadowSm  = isDark ? '0 4px 16px rgba(0,0,0,0.4)' : '0 4px 20px rgba(2,6,23,0.04)';
    const shadowMd  = isDark ? '0 8px 30px rgba(0,0,0,0.5)' : '0 8px 30px rgba(2,6,23,0.06)';
    const shadowLg  = isDark ? '0 16px 48px rgba(0,0,0,0.6)': '0 20px 50px rgba(2,6,23,0.10)';

    return createTheme({
      direction: isRTL ? 'rtl' : 'ltr',

      // ── Colour palette ──────────────────────────────────────────
      palette: {
        mode,
        primary: { main: accent, light: `${accent}26`, contrastText: '#ffffff' },
        secondary: { main: isDark ? '#818CF8' : '#6366F1' },
        background: { default: bgDefault, paper: bgPaper },
        text: {
          primary:   isDark ? '#F1F5F9' : '#0F172A',   // slate-50 / slate-900
          secondary: isDark ? '#94A3B8' : '#64748B',   // slate-400 / slate-500
          disabled:  isDark ? '#475569' : '#94A3B8',
        },
        success: { main: '#10B981', light: '#D1FAE5', dark: '#065F46' },
        warning: { main: '#F59E0B', light: '#FEF3C7', dark: '#92400E' },
        error:   { main: '#EF4444', light: '#FEE2E2', dark: '#991B1B' },
        info:    { main: '#3B82F6', light: '#DBEAFE', dark: '#1E40AF' },
        divider: borderColor,
        grey: isDark
          ? { 50:'#18181B',100:'#27272A',200:'#3F3F46',300:'#52525B',400:'#71717A',500:'#A1A1AA',600:'#D4D4D8',700:'#E4E4E7',800:'#F4F4F5',900:'#FAFAFA' }
          : { 50:'#F8FAFC',100:'#F1F5F9',200:'#E2E8F0',300:'#CBD5E1',400:'#94A3B8',500:'#64748B',600:'#475569',700:'#334155',800:'#1E293B',900:'#0F172A' },
      },

      // ── Typography ──────────────────────────────────────────────
      typography: {
        fontFamily: '"Inter", "Vazirmatn", "system-ui", sans-serif',
        h1: { fontWeight: 800, letterSpacing: '-0.03em' },
        h2: { fontWeight: 700, letterSpacing: '-0.025em' },
        h3: { fontWeight: 700, letterSpacing: '-0.02em' },
        h4: { fontWeight: 700, letterSpacing: '-0.015em' },
        h5: { fontWeight: 600, letterSpacing: '-0.01em' },
        h6: { fontWeight: 600, letterSpacing: '-0.01em' },
        subtitle1: { fontWeight: 500 },
        subtitle2: { fontWeight: 600, fontSize: '0.8125rem' },
        body1:  { fontSize: '0.875rem',  lineHeight: 1.6 },
        body2:  { fontSize: '0.8125rem', lineHeight: 1.6 },
        caption:{ fontSize: '0.75rem' },
        button: { textTransform: 'none', fontWeight: 600, fontSize: '0.875rem' },
      },

      // ── Shape — MUI base radius ─────────────────────────────────
      shape: { borderRadius: 12 },

      // ── Component overrides ─────────────────────────────────────
      components: {

        MuiCssBaseline: {
          styleOverrides: {
            '*, *::before, *::after': { boxSizing: 'border-box' },
            body: {
              backgroundColor: bgDefault,
              color: isDark ? '#F1F5F9' : '#0F172A',
              WebkitFontSmoothing: 'antialiased',
              MozOsxFontSmoothing: 'grayscale',
              minHeight: '100dvh',
            },
            '::-webkit-scrollbar':       { width: 6, height: 6 },
            '::-webkit-scrollbar-track': { background: 'transparent' },
            '::-webkit-scrollbar-thumb': {
              background: isDark ? 'rgba(255,255,255,0.12)' : '#CBD5E1',
              borderRadius: 99,
            },
            '::-webkit-scrollbar-thumb:hover': {
              background: isDark ? 'rgba(255,255,255,0.2)' : '#94A3B8',
            },
            // Design system CSS vars — usable in inline styles
            ':root': {
              '--ds-bg':       bgDefault,
              '--ds-surface':  bgPaper,
              '--ds-border':   borderColor,
              '--ds-accent':   accent,
              '--ds-shadow-xs': shadowXs,
              '--ds-shadow-sm': shadowSm,
              '--ds-shadow-md': shadowMd,
            },
          },
        },

        // ── Button ── (pill-shaped premium SaaS) ──────────────────
        MuiButton: {
          defaultProps: { disableElevation: true },
          styleOverrides: {
            root: {
              borderRadius: 999,
              padding: '8px 18px',
              fontWeight: 600,
              fontSize: '0.8125rem',
              letterSpacing: '-0.01em',
              transition: 'all 0.2s cubic-bezier(0.4,0,0.2,1)',
              '&:hover': { transform: 'translateY(-1px)' },
              '&:active': { transform: 'translateY(0)' },
              '&:focus-visible': {
                outline: 'none',
                boxShadow: `0 0 0 3px ${accent}33`,
              },
            },
            sizeSmall:  { padding: '6px 14px', fontSize: '0.75rem'  },
            sizeLarge:  { padding: '10px 24px', fontSize: '0.9375rem' },
            contained: { boxShadow: 'none', '&:hover': { boxShadow: 'none' } },
            containedPrimary: {
              background: isDark ? accent : 'linear-gradient(160deg, #1E293B 0%, #0F172A 100%)',
              color: '#ffffff',
              boxShadow: isDark ? `0 8px 20px ${accent}40` : '0 8px 20px rgba(2,6,23,0.18)',
              '&:hover': {
                background: isDark ? accentHover : 'linear-gradient(160deg, #334155 0%, #1E293B 100%)',
                boxShadow: isDark ? `0 10px 28px ${accent}55` : '0 10px 28px rgba(2,6,23,0.22)',
              },
              '&.Mui-disabled': {
                background: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
                color: isDark ? 'rgba(255,255,255,0.3)' : '#94A3B8',
                boxShadow: 'none',
              },
            },
            outlined: {
              border: `1px solid ${isDark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.10)'}`,
              background: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.85)',
              backdropFilter: 'blur(10px)',
              color: isDark ? '#E2E8F0' : '#1E293B',
              boxShadow: shadowXs,
              '&:hover': {
                background: isDark ? 'rgba(255,255,255,0.08)' : '#ffffff',
                borderColor: isDark ? 'rgba(255,255,255,0.20)' : 'rgba(15,23,42,0.16)',
                boxShadow: shadowSm,
              },
            },
            text: {
              color: isDark ? '#94A3B8' : '#64748B',
              '&:hover': {
                background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.04)',
                color: isDark ? '#F1F5F9' : '#0F172A',
              },
            },
          },
        },

        // ── IconButton ── (round, accessible focus) ───────────────
        MuiIconButton: {
          styleOverrides: {
            root: {
              borderRadius: 999,
              transition: 'all 0.2s ease',
              color: isDark ? '#94A3B8' : '#64748B',
              '&:hover': {
                background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)',
                color: isDark ? '#F1F5F9' : '#0F172A',
              },
              '&:focus-visible': {
                outline: 'none',
                boxShadow: `0 0 0 3px ${accent}33`,
              },
            },
          },
        },

        // ── Card ── (white card floating on blue-gray canvas) ───────
        MuiCard: {
          defaultProps: { elevation: 0 },
          styleOverrides: {
            root: {
              borderRadius: 20,
              background: isDark ? '#1a1d24' : '#ffffff',
              border: 'none',
              boxShadow: isDark
                ? '0 0 0 1px rgba(255,255,255,0.06), 0 4px 16px rgba(0,0,0,0.40)'
                : '0 0 0 1px rgba(15,23,42,0.04), 0 2px 4px rgba(15,23,42,0.04), 0 8px 24px rgba(15,23,42,0.08)',
              backgroundImage: 'none',
              transition: 'box-shadow 0.25s ease, transform 0.25s ease',
              '&:hover': {
                boxShadow: isDark
                  ? '0 0 0 1px rgba(255,255,255,0.08), 0 8px 32px rgba(0,0,0,0.55)'
                  : '0 0 0 1px rgba(15,23,42,0.06), 0 4px 12px rgba(15,23,42,0.08), 0 16px 40px rgba(15,23,42,0.12)',
              },
            },
          },
        },

        // ── CardContent consistent padding ───────────────────────
        MuiCardContent: {
          styleOverrides: {
            root: {
              padding: '24px',
              '&:last-child': { paddingBottom: '24px' },
            },
          },
        },

        // ── Paper ──────────────────────────────────────────────────
        MuiPaper: {
          defaultProps: { elevation: 0 },
          styleOverrides: {
            root: {
              backgroundImage: 'none',
              background: bgPaper,
            },
            rounded: { borderRadius: 20 },
            elevation0: {
              boxShadow: 'none',
              border: 'none',
            },
            elevation1: {
              boxShadow: isDark
                ? '0 0 0 1px rgba(255,255,255,0.06), 0 4px 16px rgba(0,0,0,0.40)'
                : '0 0 0 1px rgba(15,23,42,0.04), 0 2px 4px rgba(15,23,42,0.04), 0 8px 24px rgba(15,23,42,0.08)',
              border: 'none',
              borderRadius: 20,
            },
            elevation2: {
              boxShadow: shadowMd,
              border: 'none',
              borderRadius: 24,
            },
            elevation3: {
              boxShadow: shadowLg,
              borderRadius: 28,
            },
          },
        },

        // ── Dialog ─────────────────────────────────────────────────
        MuiDialog: {
          styleOverrides: {
            paper: {
              borderRadius: 28,
              background: bgPaper,
              border: `1px solid ${borderColor}`,
              boxShadow: shadowLg,
            },
            backdrop: {
              backgroundColor: isDark ? 'rgba(0,0,0,0.65)' : 'rgba(15,23,42,0.40)',
              backdropFilter: 'blur(6px)',
            },
          },
        },

        MuiBackdrop: {
          styleOverrides: {
            root: {
              backgroundColor: isDark ? 'rgba(0,0,0,0.65)' : 'rgba(15,23,42,0.35)',
            },
          },
        },

        // ── Table ── (borderless premium) ──────────────────────────
        MuiTableContainer: {
          styleOverrides: {
            root: {
              borderRadius: 20,
              border: 'none',
              boxShadow: isDark
                ? '0 0 0 1px rgba(255,255,255,0.06), 0 4px 16px rgba(0,0,0,0.40)'
                : '0 0 0 1px rgba(15,23,42,0.04), 0 2px 4px rgba(15,23,42,0.04), 0 8px 24px rgba(15,23,42,0.08)',
              overflow: 'hidden',
              background: isDark ? '#1a1d24' : '#ffffff',
            },
          },
        },
        MuiTable: {
          styleOverrides: { root: { borderCollapse: 'separate', borderSpacing: 0 } },
        },
        MuiTableCell: {
          styleOverrides: {
            root: {
              borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.05)'}`,
              borderRight: 'none',
              borderLeft: 'none',
              padding: '16px 20px',
              color: isDark ? '#E2E8F0' : '#1E293B',
              fontSize: '0.875rem',
              fontVariantNumeric: 'tabular-nums',
            },
            head: {
              fontWeight: 700,
              fontSize: '0.7rem',
              color: isDark ? '#64748B' : '#94A3B8',
              backgroundColor: 'transparent',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)'}`,
              padding: '14px 20px',
            },
          },
        },
        MuiTableRow: {
          styleOverrides: {
            root: {
              transition: 'background-color 0.18s ease',
              '&:last-child td': { borderBottom: 0 },
              '&:hover:not(.MuiTableRow-head)': {
                backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(248,250,252,0.7)',
              },
            },
          },
        },

        // ── TextField ─────────────────────────────────────────────
        MuiTextField: {
          defaultProps: { variant: 'outlined', size: 'small' },
          styleOverrides: {
            root: {
              '& .MuiOutlinedInput-root': {
                borderRadius: 10,
                background: isDark ? 'rgba(255,255,255,0.04)' : '#FFFFFF',
                transition: 'all 0.15s ease',
                '& fieldset': { borderColor },
                '&:hover fieldset': {
                  borderColor: isDark ? 'rgba(255,255,255,0.18)' : '#CBD5E1',
                },
                '&.Mui-focused': {
                  background: isDark ? 'rgba(255,255,255,0.06)' : '#FFFFFF',
                  '& fieldset': { borderColor: accent, borderWidth: '2px' },
                },
              },
              '& .MuiInputLabel-root': {
                color: isDark ? '#64748B' : '#94A3B8',
                fontSize: '0.875rem',
                '&.Mui-focused': { color: accent },
              },
              '& .MuiInputBase-input': {
                fontSize: '0.875rem',
              },
            },
          },
        },

        // ── Select ────────────────────────────────────────────────
        MuiSelect: {
          styleOverrides: {
            outlined: { borderRadius: 10 },
          },
        },
        MuiOutlinedInput: {
          styleOverrides: {
            root: {
              borderRadius: 10,
              background: isDark ? 'rgba(255,255,255,0.04)' : '#FFFFFF',
              '& fieldset': { borderColor },
              '&:hover fieldset': {
                borderColor: isDark ? 'rgba(255,255,255,0.18)' : '#CBD5E1',
              },
              '&.Mui-focused fieldset': {
                borderColor: accent,
                borderWidth: '2px',
              },
            },
          },
        },
        MuiInputLabel: {
          styleOverrides: {
            root: {
              color: isDark ? '#64748B' : '#94A3B8',
              fontSize: '0.875rem',
              '&.Mui-focused': { color: accent },
            },
          },
        },

        // ── Chip ── (pill) ─────────────────────────────────────────
        MuiChip: {
          styleOverrides: {
            root: {
              borderRadius: 999,
              fontWeight: 600,
              fontSize: '0.72rem',
              height: 24,
              letterSpacing: '-0.01em',
              border: 'none',
            },
            colorSuccess: {
              backgroundColor: isDark ? 'rgba(16,185,129,0.15)' : '#D1FAE5',
              color: isDark ? '#34D399' : '#065F46',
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
            colorPrimary: {
              backgroundColor: isDark ? `${accent}26` : `${accent}18`,
              color: accent,
            },
          },
        },

        // ── Avatar ────────────────────────────────────────────────
        MuiAvatar: {
          styleOverrides: {
            root: { border: 'none', boxShadow: 'none', fontWeight: 700 },
          },
        },

        // ── Tooltip ───────────────────────────────────────────────
        MuiTooltip: {
          styleOverrides: {
            tooltip: {
              borderRadius: 8,
              fontSize: '0.75rem',
              fontWeight: 500,
              backgroundColor: isDark ? '#1E293B' : '#0F172A',
              boxShadow: shadowSm,
              padding: '6px 12px',
            },
            arrow: { color: isDark ? '#1E293B' : '#0F172A' },
          },
        },

        // ── Popover / Menu ────────────────────────────────────────
        MuiPopover: {
          styleOverrides: {
            paper: {
              borderRadius: 16,
              background: bgPaper,
              border: `1px solid ${borderColor}`,
              boxShadow: shadowMd,
            },
          },
        },
        MuiMenu: {
          styleOverrides: {
            paper: {
              borderRadius: 12,
              background: bgPaper,
              border: `1px solid ${borderColor}`,
              boxShadow: shadowMd,
              '& .MuiMenuItem-root': {
                fontSize: '0.875rem',
                borderRadius: 8,
                margin: '2px 6px',
                padding: '7px 12px',
                '&:hover': {
                  background: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                },
                '&.Mui-selected': {
                  background: isDark ? `${accent}1A` : `${accent}0F`,
                  color: accent,
                  '&:hover': { background: isDark ? `${accent}26` : `${accent}18` },
                },
              },
            },
          },
        },
        MuiMenuItem: {
          styleOverrides: {
            root: {
              fontSize: '0.875rem',
              borderRadius: 8,
              margin: '2px 6px',
              '&:hover': {
                background: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
              },
            },
          },
        },

        // ── List ──────────────────────────────────────────────────
        MuiListItemButton: {
          styleOverrides: {
            root: {
              borderRadius: 10,
              transition: 'all 0.1s ease',
            },
          },
        },

        // ── Alert ─────────────────────────────────────────────────
        MuiAlert: {
          styleOverrides: {
            root: {
              borderRadius: 10,
              fontWeight: 500,
              fontSize: '0.875rem',
            },
            standardSuccess: {
              backgroundColor: isDark ? 'rgba(16,185,129,0.1)' : '#F0FDF4',
              color: isDark ? '#34D399' : '#065F46',
              border: '1px solid',
              borderColor: isDark ? 'rgba(16,185,129,0.2)' : '#BBF7D0',
            },
            standardError: {
              backgroundColor: isDark ? 'rgba(239,68,68,0.1)' : '#FEF2F2',
              color: isDark ? '#FC8181' : '#991B1B',
              border: '1px solid',
              borderColor: isDark ? 'rgba(239,68,68,0.2)' : '#FECACA',
            },
            standardWarning: {
              backgroundColor: isDark ? 'rgba(245,158,11,0.1)' : '#FFFBEB',
              color: isDark ? '#FCD34D' : '#92400E',
              border: '1px solid',
              borderColor: isDark ? 'rgba(245,158,11,0.2)' : '#FDE68A',
            },
            standardInfo: {
              backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#EFF6FF',
              color: isDark ? '#93C5FD' : '#1E40AF',
              border: '1px solid',
              borderColor: isDark ? 'rgba(59,130,246,0.2)' : '#BFDBFE',
            },
          },
        },

        // ── Snackbar ──────────────────────────────────────────────
        MuiSnackbar: {
          defaultProps: { anchorOrigin: { vertical: 'top', horizontal: 'center' } },
        },

        // ── Divider ───────────────────────────────────────────────
        MuiDivider: {
          styleOverrides: { root: { borderColor } },
        },

        // ── LinearProgress ────────────────────────────────────────
        MuiLinearProgress: {
          styleOverrides: {
            root: {
              borderRadius: 99,
              backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
              height: 6,
            },
            bar: { borderRadius: 99, backgroundColor: accent },
          },
        },

        // ── Tabs ──────────────────────────────────────────────────
        MuiTab: {
          styleOverrides: {
            root: {
              textTransform: 'none',
              fontWeight: 600,
              fontSize: '0.875rem',
              minHeight: 40,
            },
          },
        },

        // ── Switch ────────────────────────────────────────────────
        MuiSwitch: {
          styleOverrides: {
            switchBase: {
              '&.Mui-checked': {
                color: accent,
                '& + .MuiSwitch-track': { backgroundColor: accent, opacity: 0.5 },
              },
            },
          },
        },

        // ── FormControl ───────────────────────────────────────────
        MuiFormHelperText: {
          styleOverrides: {
            root: { fontSize: '0.75rem', marginTop: 4 },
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
