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
  blue:    { light: '#2563EB', dark: '#6366F1' },
  emerald: { light: '#059669', dark: '#10B981' },
  violet:  { light: '#7C3AED', dark: '#8B5CF6' },
  amber:   { light: '#D97706', dark: '#F59E0B' },
  rose:    { light: '#E11D48', dark: '#F43F5E' },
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
    root.style.setProperty('--glass-bg',
      mode === 'light' ? 'rgba(255,255,255,0.95)' : 'rgba(15,23,42,0.72)'
    );
    root.style.setProperty('--glass-border',
      mode === 'light' ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.06)'
    );
  }, [mode]);

  const theme = useMemo(() => {
    const isDark = mode === 'dark';
    const colors = colorMap[primaryColor];
    const accent = isDark ? colors.dark : colors.light;

    const bgDefault  = isDark ? '#09090B'  : '#F4F7FE';
    const bgPaper    = isDark ? 'rgba(22,28,45,0.92)' : '#FFFFFF';
    const borderColor = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)';

    const shadowSm = isDark
      ? '0 2px 8px rgba(0,0,0,0.4)'
      : '0 1px 3px rgba(15,23,42,0.04), 0 4px 16px rgba(15,23,42,0.04)';
    const shadowMd = isDark
      ? '0 4px 24px rgba(0,0,0,0.5)'
      : '0 4px 24px rgba(15,23,42,0.06), 0 1px 4px rgba(15,23,42,0.03)';
    const shadowLg = isDark
      ? '0 12px 48px rgba(0,0,0,0.6)'
      : '0 10px 40px rgba(15,23,42,0.08), 0 2px 8px rgba(15,23,42,0.04)';

    return createTheme({
      palette: {
        mode,
        primary: {
          main: accent,
          light: `${accent}cc`,
          dark: `${accent}dd`,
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
          : { 50:'#F8FAFC',100:'#F1F5F9',200:'#E2E8F0',300:'#CBD5E1',400:'#94A3B8',500:'#64748B',600:'#475569',700:'#334155',800:'#1E293B',900:'#0F172A' },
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
        button: { textTransform: 'none', fontWeight: 700, letterSpacing: '-0.01em' },
      },

      shape: { borderRadius: 14 },

      components: {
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

        MuiButton: {
          styleOverrides: {
            root: {
              borderRadius: 12,
              padding: '10px 22px',
              boxShadow: 'none',
              transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
              fontWeight: 700,
              '&:hover': {
                boxShadow: 'none',
                transform: 'translateY(-2px)',
              },
              '&:active': { transform: 'translateY(0)' },
            },
            containedPrimary: {
              background: `linear-gradient(135deg, ${accent} 0%, ${accent}dd 100%)`,
              color: '#ffffff',
              boxShadow: `0 4px 14px ${accent}40`,
              '&:hover': {
                background: `linear-gradient(135deg, ${accent}ee 0%, ${accent} 100%)`,
                boxShadow: `0 6px 20px ${accent}50`,
                transform: 'translateY(-2px)',
              },
            },
            outlined: {
              borderColor: borderColor,
              background: isDark ? 'rgba(255,255,255,0.03)' : '#FFFFFF',
              color: isDark ? '#F1F5F9' : '#0F172A',
              '&:hover': {
                background: isDark ? 'rgba(255,255,255,0.06)' : '#F8FAFC',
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

        MuiCard: {
          styleOverrides: {
            root: {
              borderRadius: 20,
              background: bgPaper,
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
              boxShadow: shadowSm,
              border: `1px solid ${borderColor}`,
            },
            elevation2: {
              boxShadow: shadowMd,
              border: `1px solid ${borderColor}`,
            },
            elevation3: {
              boxShadow: shadowLg,
              border: `1px solid ${borderColor}`,
            },
          },
        },

        MuiDialog: {
          styleOverrides: {
            paper: {
              borderRadius: 24,
              background: isDark ? 'rgba(15,23,42,0.97)' : '#FFFFFF',
              border: `1px solid ${borderColor}`,
              boxShadow: isDark
                ? '0 24px 64px rgba(0,0,0,0.7)'
                : '0 24px 64px rgba(15,23,42,0.14), 0 8px 24px rgba(15,23,42,0.06)',
            },
            backdrop: {
              backdropFilter: 'blur(6px)',
              backgroundColor: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(15,23,42,0.3)',
            },
          },
        },

        MuiBackdrop: {
          styleOverrides: {
            root: {
              backdropFilter: 'blur(6px)',
              backgroundColor: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(15,23,42,0.3)',
            },
          },
        },

        MuiTableContainer: {
          styleOverrides: {
            root: {
              borderRadius: 16,
              border: `1px solid ${borderColor}`,
              boxShadow: 'none',
              overflow: 'hidden',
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
              padding: '16px 24px',
              color: isDark ? '#F1F5F9' : '#0F172A',
              textAlign: 'right',
              fontSize: '0.875rem',
            },
            head: {
              fontWeight: 700,
              fontSize: '0.72rem',
              color: isDark ? '#64748B' : '#64748B',
              backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC',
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
              transition: 'background-color 0.15s ease',
              '&:last-child td': { borderBottom: 0 },
              '&:hover': {
                backgroundColor: isDark ? 'rgba(255,255,255,0.025)' : 'rgba(37,99,235,0.02)',
              },
              '&.MuiTableRow-head:hover': {
                backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC',
              },
            },
          },
        },

        MuiTextField: {
          defaultProps: { variant: 'outlined', size: 'small' },
          styleOverrides: {
            root: {
              '& .MuiOutlinedInput-root': {
                borderRadius: 10,
                background: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC',
                transition: 'all 0.2s ease',
                '& fieldset': { borderColor },
                '&:hover fieldset': {
                  borderColor: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(15,23,42,0.2)',
                },
                '&.Mui-focused': {
                  background: isDark ? 'rgba(255,255,255,0.06)' : '#FFFFFF',
                  '& fieldset': { borderColor: accent, borderWidth: '2px' },
                  boxShadow: `0 0 0 3px ${accent}18`,
                },
              },
              '& .MuiInputLabel-root': {
                color: isDark ? '#64748B' : '#94A3B8',
                '&.Mui-focused': { color: accent },
              },
            },
          },
        },

        MuiSelect: {
          styleOverrides: {
            outlined: { borderRadius: 10 },
          },
        },

        MuiChip: {
          styleOverrides: {
            root: {
              borderRadius: 999,
              fontWeight: 600,
              letterSpacing: '-0.01em',
              fontSize: '0.75rem',
            },
            colorSuccess: {
              backgroundColor: isDark ? 'rgba(16,185,129,0.15)' : '#DCFCE7',
              color: isDark ? '#34D399' : '#166534',
            },
            colorWarning: {
              backgroundColor: isDark ? 'rgba(245,158,11,0.15)' : '#FEF9C3',
              color: isDark ? '#FCD34D' : '#854D0E',
            },
            colorError: {
              backgroundColor: isDark ? 'rgba(239,68,68,0.15)' : '#FEE2E2',
              color: isDark ? '#FC8181' : '#991B1B',
            },
            colorInfo: {
              backgroundColor: isDark ? 'rgba(37,99,235,0.15)' : '#DBEAFE',
              color: isDark ? '#818CF8' : '#1E40AF',
            },
          },
        },

        MuiAvatar: {
          styleOverrides: {
            root: {
              border: `2px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.9)'}`,
              boxShadow: `0 0 0 1px ${borderColor}`,
            },
          },
        },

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

        MuiPopover: {
          styleOverrides: {
            paper: {
              borderRadius: 16,
              background: isDark ? 'rgba(9,12,23,0.98)' : '#FFFFFF',
              border: `1px solid ${borderColor}`,
              boxShadow: shadowLg,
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
              fontWeight: 500,
            },
            standardSuccess: {
              borderColor: 'rgba(16,185,129,0.2)',
              backgroundColor: isDark ? 'rgba(16,185,129,0.1)' : '#F0FDF4',
            },
            standardError: {
              borderColor: 'rgba(239,68,68,0.2)',
              backgroundColor: isDark ? 'rgba(239,68,68,0.1)' : '#FEF2F2',
            },
            standardWarning: {
              borderColor: 'rgba(245,158,11,0.2)',
              backgroundColor: isDark ? 'rgba(245,158,11,0.1)' : '#FFFBEB',
            },
            standardInfo: {
              borderColor: 'rgba(37,99,235,0.2)',
              backgroundColor: isDark ? 'rgba(37,99,235,0.1)' : '#EFF6FF',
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
              backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
              height: 6,
            },
            bar: { borderRadius: 99 },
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
