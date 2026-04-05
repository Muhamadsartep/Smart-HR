import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { createTheme, ThemeProvider as MuiThemeProvider } from '@mui/material/styles';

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
  blue:    { light: '#0F172A', dark: '#6366F1' },
  emerald: { light: '#065F46', dark: '#10B981' },
  violet:  { light: '#5B21B6', dark: '#8B5CF6' },
  amber:   { light: '#92400E', dark: '#F59E0B' },
  rose:    { light: '#9F1239', dark: '#F43F5E' },
};

export const useThemeMode = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useThemeMode must be used within a ThemeModeProvider');
  return context;
};

export const ThemeModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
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
    // Set CSS custom properties for glassmorphism
    root.style.setProperty('--glass-bg',
      mode === 'light'
        ? 'rgba(255,255,255,0.72)'
        : 'rgba(15,23,42,0.72)'
    );
    root.style.setProperty('--glass-border',
      mode === 'light'
        ? 'rgba(255,255,255,0.8)'
        : 'rgba(255,255,255,0.06)'
    );
  }, [mode]);

  const theme = useMemo(() => {
    const isDark = mode === 'dark';
    const colors = colorMap[primaryColor];
    const accent = isDark ? colors.dark : colors.light;

    // ── Background tokens ────────────────────────────────────────
    const bgDefault = isDark ? '#09090B' : '#F8FAFC';
    const bgPaper   = isDark ? 'rgba(22,28,45,0.85)' : 'rgba(255,255,255,0.80)';

    // ── Shadow tokens ────────────────────────────────────────────
    const shadowSm  = isDark
      ? '0 2px 8px rgba(0,0,0,0.4), 0 1px 3px rgba(0,0,0,0.3)'
      : '0 1px 3px rgba(15,23,42,0.04), 0 4px 16px rgba(15,23,42,0.04)';
    const shadowMd  = isDark
      ? '0 4px 24px rgba(0,0,0,0.5), 0 2px 8px rgba(0,0,0,0.4)'
      : '0 4px 24px rgba(15,23,42,0.06), 0 8px 32px rgba(15,23,42,0.04)';
    const shadowLg  = isDark
      ? '0 12px 48px rgba(0,0,0,0.6), 0 4px 16px rgba(0,0,0,0.4)'
      : '0 12px 48px rgba(15,23,42,0.10), 0 4px 16px rgba(15,23,42,0.06)';

    // ── Border token ─────────────────────────────────────────────
    const borderColor = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.08)';

    return createTheme({
      palette: {
        mode,
        primary: {
          main: accent,
          light: isDark ? `${accent}cc` : `${accent}99`,
          dark: isDark ? `${accent}dd` : `${accent}ee`,
          contrastText: '#ffffff',
        },
        secondary: { main: isDark ? '#818CF8' : '#6366F1' },
        background: { default: bgDefault, paper: bgPaper },
        text: {
          primary:   isDark ? '#F1F5F9' : '#0F172A',
          secondary: isDark ? '#94A3B8' : '#64748B',
        },
        success: { main: '#10B981' },
        warning: { main: '#F59E0B' },
        error:   { main: '#EF4444' },
        divider: borderColor,
        grey: isDark
          ? { 50:'#18181B',100:'#27272A',200:'#3F3F46',300:'#52525B',400:'#71717A',500:'#A1A1AA',600:'#D4D4D8',700:'#E4E4E7',800:'#F4F4F5',900:'#FAFAFA' }
          : { 50:'#FAFAFA',100:'#F4F4F5',200:'#E4E4E7',300:'#D4D4D8',400:'#A1A1AA',500:'#71717A',600:'#52525B',700:'#3F3F46',800:'#27272A',900:'#18181B' },
      },

      typography: {
        fontFamily: '"Inter", "Vazirmatn", "system-ui", sans-serif',
        h1: { fontWeight: 800, letterSpacing: '-0.03em', color: isDark ? '#F8FAFC' : '#0F172A' },
        h2: { fontWeight: 800, letterSpacing: '-0.025em', color: isDark ? '#F8FAFC' : '#0F172A' },
        h3: { fontWeight: 700, letterSpacing: '-0.02em', color: isDark ? '#F1F5F9' : '#0F172A' },
        h4: { fontWeight: 700, letterSpacing: '-0.02em', color: isDark ? '#F1F5F9' : '#0F172A' },
        h5: { fontWeight: 700, letterSpacing: '-0.015em' },
        h6: { fontWeight: 700, letterSpacing: '-0.015em' },
        subtitle1: { fontWeight: 600, letterSpacing: '-0.01em' },
        subtitle2: { fontWeight: 600, letterSpacing: '-0.01em' },
        body1: { letterSpacing: '-0.01em' },
        body2: { letterSpacing: '-0.01em', color: isDark ? '#94A3B8' : '#64748B' },
        button: { textTransform: 'none', fontWeight: 600, letterSpacing: '-0.01em' },
      },

      shape: { borderRadius: 14 },

      components: {
        // ── Global baseline ────────────────────────────────────────
        MuiCssBaseline: {
          styleOverrides: {
            body: {
              backgroundColor: bgDefault,
              color: isDark ? '#F1F5F9' : '#0F172A',
              WebkitFontSmoothing: 'antialiased',
              MozOsxFontSmoothing: 'grayscale',
            },
            '::-webkit-scrollbar': { width: 5, height: 5 },
            '::-webkit-scrollbar-track': { background: 'transparent' },
            '::-webkit-scrollbar-thumb': {
              background: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)',
              borderRadius: 99,
            },
            '::-webkit-scrollbar-thumb:hover': {
              background: isDark ? 'rgba(255,255,255,0.2)' : 'rgba(15,23,42,0.2)',
            },
          },
        },

        // ── Buttons ────────────────────────────────────────────────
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
              '&:active': { transform: 'translateY(0)' },
            },
            containedPrimary: {
              background: isDark
                ? `linear-gradient(135deg, ${accent} 0%, ${accent}bb 100%)`
                : `linear-gradient(160deg, #1E293B 0%, #0F172A 100%)`,
              color: '#ffffff',
              boxShadow: isDark
                ? `0 4px 16px ${accent}44, inset 0 1px 0 rgba(255,255,255,0.1)`
                : '0 2px 8px rgba(15,23,42,0.2)',
              '&:hover': {
                background: isDark
                  ? `linear-gradient(135deg, ${accent}ee 0%, ${accent} 100%)`
                  : 'linear-gradient(160deg, #334155 0%, #1E293B 100%)',
                boxShadow: isDark
                  ? `0 6px 20px ${accent}55`
                  : '0 4px 16px rgba(15,23,42,0.3)',
              },
            },
            outlined: {
              borderColor: borderColor,
              background: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.8)',
              color: isDark ? '#F1F5F9' : '#0F172A',
              backdropFilter: 'blur(8px)',
              '&:hover': {
                background: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.95)',
                borderColor: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(15,23,42,0.2)',
              },
            },
            text: {
              color: isDark ? '#94A3B8' : '#64748B',
              '&:hover': {
                background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)',
                color: isDark ? '#F1F5F9' : '#0F172A',
              },
            },
          },
        },

        // ── Cards — premium glassmorphism ─────────────────────────
        MuiCard: {
          styleOverrides: {
            root: {
              borderRadius: 20,
              background: bgPaper,
              backdropFilter: 'blur(20px) saturate(180%)',
              WebkitBackdropFilter: 'blur(20px) saturate(180%)',
              border: `1px solid ${borderColor}`,
              boxShadow: shadowMd,
              backgroundImage: 'none',
              transition: 'box-shadow 0.3s ease, transform 0.3s ease',
              '&:hover': {
                boxShadow: shadowLg,
                transform: 'translateY(-2px)',
              },
            },
          },
        },

        // ── Paper — glass surface ─────────────────────────────────
        MuiPaper: {
          styleOverrides: {
            root: {
              backgroundImage: 'none',
              background: bgPaper,
              backdropFilter: 'blur(16px) saturate(180%)',
              WebkitBackdropFilter: 'blur(16px) saturate(180%)',
            },
            elevation0: {
              boxShadow: 'none',
              backdropFilter: 'none',
              background: 'transparent',
            },
            elevation1: {
              boxShadow: shadowSm,
              border: `1px solid ${borderColor}`,
            },
            elevation2: {
              boxShadow: shadowMd,
              border: `1px solid ${borderColor}`,
            },
            elevation3: {
              boxShadow: shadowLg,
            },
          },
        },

        // ── Dialog ────────────────────────────────────────────────
        MuiDialog: {
          styleOverrides: {
            paper: {
              borderRadius: 24,
              background: isDark ? 'rgba(15,23,42,0.92)' : 'rgba(255,255,255,0.95)',
              backdropFilter: 'blur(24px) saturate(180%)',
              WebkitBackdropFilter: 'blur(24px) saturate(180%)',
              border: `1px solid ${borderColor}`,
              boxShadow: isDark
                ? '0 24px 64px rgba(0,0,0,0.7), 0 8px 24px rgba(0,0,0,0.5)'
                : '0 24px 64px rgba(15,23,42,0.16), 0 8px 24px rgba(15,23,42,0.08)',
            },
            backdrop: {
              backdropFilter: 'blur(6px)',
              backgroundColor: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(15,23,42,0.35)',
            },
          },
        },

        // ── Backdrop ──────────────────────────────────────────────
        MuiBackdrop: {
          styleOverrides: {
            root: {
              backdropFilter: 'blur(6px)',
              backgroundColor: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(15,23,42,0.35)',
            },
          },
        },

        // ── Tables ────────────────────────────────────────────────
        MuiTableCell: {
          styleOverrides: {
            root: {
              borderBottom: `1px solid ${borderColor}`,
              padding: '14px 20px',
              color: isDark ? '#F1F5F9' : '#0F172A',
              textAlign: 'right',
            },
            head: {
              fontWeight: 700,
              fontSize: '0.72rem',
              color: isDark ? '#64748B' : '#64748B',
              backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.02)',
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              borderBottom: `1px solid ${borderColor}`,
              textAlign: 'right',
            },
          },
        },
        MuiTableRow: {
          styleOverrides: {
            root: {
              transition: 'background-color 0.2s ease',
              '&:hover': {
                backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.02)',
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
                borderRadius: 12,
                background: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.9)',
                backdropFilter: 'blur(8px)',
                transition: 'all 0.2s ease',
                '& fieldset': { borderColor },
                '&:hover fieldset': {
                  borderColor: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(15,23,42,0.2)',
                },
                '&.Mui-focused': {
                  '& fieldset': { borderColor: accent, borderWidth: '1.5px' },
                  boxShadow: `0 0 0 3px ${accent}20`,
                },
              },
              '& .MuiInputLabel-root': {
                color: isDark ? '#64748B' : '#94A3B8',
                '&.Mui-focused': { color: accent },
              },
            },
          },
        },

        // ── Select ────────────────────────────────────────────────
        MuiSelect: {
          styleOverrides: {
            outlined: { borderRadius: 12 },
          },
        },

        // ── Chip ──────────────────────────────────────────────────
        MuiChip: {
          styleOverrides: {
            root: {
              borderRadius: 8,
              fontWeight: 600,
              letterSpacing: '-0.01em',
            },
            colorSuccess: {
              backgroundColor: isDark ? 'rgba(16,185,129,0.15)' : '#ECFDF5',
              color: isDark ? '#34D399' : '#065F46',
            },
            colorWarning: {
              backgroundColor: isDark ? 'rgba(245,158,11,0.15)' : '#FFFBEB',
              color: isDark ? '#FCD34D' : '#92400E',
            },
            colorError: {
              backgroundColor: isDark ? 'rgba(239,68,68,0.15)' : '#FFF1F2',
              color: isDark ? '#FC8181' : '#9F1239',
            },
            colorInfo: {
              backgroundColor: isDark ? 'rgba(37,99,235,0.15)' : '#EFF6FF',
              color: isDark ? '#818CF8' : '#1E40AF',
            },
          },
        },

        // ── Avatar ────────────────────────────────────────────────
        MuiAvatar: {
          styleOverrides: {
            root: {
              border: `2px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.9)'}`,
              boxShadow: `0 0 0 1px ${borderColor}`,
            },
          },
        },

        // ── Tooltip ───────────────────────────────────────────────
        MuiTooltip: {
          styleOverrides: {
            tooltip: {
              borderRadius: 8,
              fontSize: '0.72rem',
              fontWeight: 600,
              backgroundColor: isDark ? '#1E293B' : '#0F172A',
              boxShadow: shadowMd,
            },
            arrow: { color: isDark ? '#1E293B' : '#0F172A' },
          },
        },

        // ── Popover ───────────────────────────────────────────────
        MuiPopover: {
          styleOverrides: {
            paper: {
              borderRadius: 16,
              background: isDark ? 'rgba(9,12,23,0.95)' : 'rgba(255,255,255,0.96)',
              backdropFilter: 'blur(20px) saturate(180%)',
              WebkitBackdropFilter: 'blur(20px) saturate(180%)',
              border: `1px solid ${borderColor}`,
              boxShadow: shadowLg,
            },
          },
        },

        // ── ListItemButton ────────────────────────────────────────
        MuiListItemButton: {
          styleOverrides: {
            root: {
              borderRadius: 10,
              transition: 'all 0.2s ease',
            },
          },
        },

        // ── Alert ─────────────────────────────────────────────────
        MuiAlert: {
          styleOverrides: {
            root: {
              borderRadius: 14,
              border: '1px solid',
            },
            standardSuccess: {
              borderColor: 'rgba(16,185,129,0.2)',
              backgroundColor: isDark ? 'rgba(16,185,129,0.1)' : '#ECFDF5',
            },
            standardError: {
              borderColor: 'rgba(239,68,68,0.2)',
              backgroundColor: isDark ? 'rgba(239,68,68,0.1)' : '#FFF1F2',
            },
            standardWarning: {
              borderColor: 'rgba(245,158,11,0.2)',
              backgroundColor: isDark ? 'rgba(245,158,11,0.1)' : '#FFFBEB',
            },
            standardInfo: {
              borderColor: 'rgba(99,102,241,0.2)',
              backgroundColor: isDark ? 'rgba(99,102,241,0.1)' : '#EFF6FF',
            },
          },
        },

        // ── Divider ───────────────────────────────────────────────
        MuiDivider: {
          styleOverrides: {
            root: { borderColor },
          },
        },
      },
    });
  }, [mode, primaryColor]);

  return (
    <ThemeContext.Provider value={{ mode, primaryColor, toggleTheme, setPrimaryColor }}>
      <MuiThemeProvider theme={theme}>
        {children}
      </MuiThemeProvider>
    </ThemeContext.Provider>
  );
};
