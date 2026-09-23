import React, { useCallback, useRef, useState } from 'react';
import {
  Box, Typography, Button, Paper, Divider, TextField
} from '@mui/material';
import { Upload, Printer, Trash2, ImageIcon, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { useThemeMode } from '../contexts/ThemeContext';

const LS_HEADER = 'shahd_hr_header';
const LS_FOOTER = 'shahd_hr_footer';

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

interface DropZoneProps {
  label: string;
  sublabel: string;
  value: string | null;
  onChange: (b64: string | null) => void;
  isDark: boolean;
}

function DropZone({ label, sublabel, value, onChange, isDark }: DropZoneProps) {
  const inputRef  = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  const handle = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('تەنها وێنەکان (JPG, PNG, SVG) قبووڵ دەکرێن');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('قەبارەی وێنە زۆر زیادە — زیاترە لە 5 MB');
      return;
    }
    const b64 = await readAsBase64(file);
    onChange(b64);
  }, [onChange]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handle(file);
  }, [handle]);

  const onFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handle(file);
    e.target.value = '';
  }, [handle]);

  return (
    <Box>
      <Typography sx={{
        fontSize: '0.82rem', fontWeight: 700,
        color: isDark ? '#94A3B8' : '#475569',
        mb: 1.25, letterSpacing: '0.04em',
        fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
        direction: 'rtl',
      }}>
        {label}
      </Typography>

      {/* Drop area */}
      <Box
        onClick={() => inputRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={onDrop}
        sx={{
          position: 'relative',
          border: `2px dashed ${drag
            ? '#3B82F6'
            : isDark ? 'rgba(255,255,255,0.12)' : '#CBD5E1'}`,
          borderRadius: '16px',
          bgcolor: drag
            ? (isDark ? 'rgba(59,130,246,0.08)' : 'rgba(59,130,246,0.04)')
            : (isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC'),
          transition: 'all 0.2s ease',
          cursor: 'pointer',
          overflow: 'hidden',
          minHeight: 120,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          '&:hover': {
            borderColor: '#3B82F6',
            bgcolor: isDark ? 'rgba(59,130,246,0.07)' : 'rgba(59,130,246,0.03)',
          },
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={onFile}
        />

        {value ? (
          <Box sx={{ width: '100%', p: 1 }}>
            <img
              src={value}
              alt={label}
              style={{
                maxHeight: 110, maxWidth: '100%',
                objectFit: 'contain', display: 'block', margin: '0 auto',
                borderRadius: 8,
              }}
            />
          </Box>
        ) : (
          <Box sx={{ textAlign: 'center', p: 3 }}>
            <Box sx={{
              width: 48, height: 48, borderRadius: '14px',
              background: isDark ? 'rgba(59,130,246,0.15)' : 'rgba(59,130,246,0.08)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              mx: 'auto', mb: 1.5,
            }}>
              <ImageIcon size={22} color="#3B82F6" strokeWidth={1.8} />
            </Box>
            <Typography sx={{
              fontSize: '0.82rem', fontWeight: 600,
              color: isDark ? '#94A3B8' : '#64748B',
              fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
              direction: 'rtl',
            }}>
              کلیک بکە یان ئەوەبکە بۆ ئێرە
            </Typography>
            <Typography sx={{
              fontSize: '0.7rem', color: isDark ? '#475569' : '#94A3B8', mt: 0.4,
              fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
            }}>
              {sublabel}
            </Typography>
          </Box>
        )}
      </Box>

      {/* Remove button */}
      {value && (
        <Button
          size="small"
          variant="text"
          startIcon={<Trash2 size={13} />}
          onClick={e => { e.stopPropagation(); onChange(null); }}
          sx={{
            mt: 1, color: '#EF4444', fontSize: '0.72rem',
            fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
            '&:hover': { bgcolor: 'rgba(239,68,68,0.08)' },
          }}
        >
          لابردنی وێنە
        </Button>
      )}
    </Box>
  );
}

export default function PrintSettings() {
  const { mode } = useThemeMode();
  const isDark   = mode === 'dark';

  const [header, setHeader] = useState<string | null>(() => localStorage.getItem(LS_HEADER));
  const [footer, setFooter] = useState<string | null>(() => localStorage.getItem(LS_FOOTER));
  const [receiptHeader, setReceiptHeader] = useState<string>(() => localStorage.getItem('receipt_header_text') || '');
  const [saved,  setSaved]  = useState(false);

  const handleSave = () => {
    if (header) localStorage.setItem(LS_HEADER, header);
    else        localStorage.removeItem(LS_HEADER);

    if (footer) localStorage.setItem(LS_FOOTER, footer);
    else        localStorage.removeItem(LS_FOOTER);

    if (receiptHeader) localStorage.setItem('receipt_header_text', receiptHeader);
    else               localStorage.removeItem('receipt_header_text');

    setSaved(true);
    toast.success('ڕێکخستنەکانی چاپکردن پاشکەوتکرا!');
    setTimeout(() => setSaved(false), 2500);
  };

  // colours
  const bg     = isDark ? '#0D1117' : '#F1F5F9';
  const cardBg = isDark ? '#161B27' : '#FFFFFF';
  const border  = isDark ? 'rgba(255,255,255,0.07)' : '#E2E8F0';
  const text    = isDark ? '#F1F5F9' : '#0F172A';
  const sub     = isDark ? '#64748B' : '#94A3B8';

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: bg, p: { xs: 2, sm: 3, md: 4 } }}>

      {/* Page header */}
      <Box sx={{ mb: 3.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 0.75 }}>
          <Box sx={{
            width: 40, height: 40, borderRadius: '11px',
            background: 'linear-gradient(135deg, #4F46E5, #06B6D4)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Printer size={19} color="#fff" strokeWidth={2.1} />
          </Box>
          <Typography sx={{
            fontSize: '1.4rem', fontWeight: 800, color: text,
            letterSpacing: '-0.02em',
            fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
          }}>
            ڕێکخستنی چاپکردن
          </Typography>
        </Box>
        <Typography sx={{
          fontSize: '0.85rem', color: sub, pr: 0.5,
          fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
          direction: 'rtl', textAlign: 'right',
        }}>
          وێنەی هێدەر و فووتەری فەرمی ئەوپەڕی A4 بۆ ڕاپۆرتەکان و پەیسلیپەکان دایبنێ
        </Typography>
      </Box>

      {/* Two-column layout */}
      <Box sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' },
        gap: 3,
        alignItems: 'start',
      }}>

        {/* ── LEFT: Upload controls ── */}
        <Paper elevation={0} sx={{
          bgcolor: cardBg,
          border: `1px solid ${border}`,
          borderRadius: '18px',
          p: { xs: 2.5, sm: 3.5 },
        }}>
          <Typography sx={{
            fontSize: '1rem', fontWeight: 700, color: text, mb: 2.5,
            fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
            direction: 'rtl',
          }}>
            بارکردنی وێنەکان
          </Typography>

          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <DropZone
              label="وێنەی هێدەر (سەرپەڕە)"
              sublabel="PNG · JPG · SVG — زیاترە لە 5 MB نەبێت"
              value={header}
              onChange={setHeader}
              isDark={isDark}
            />

            <Divider sx={{ borderColor: border }} />

            <DropZone
              label="وێنەی فووتەر (خوارپەڕە)"
              sublabel="PNG · JPG · SVG — زیاترە لە 5 MB نەبێت"
              value={footer}
              onChange={setFooter}
              isDark={isDark}
            />

            <Divider sx={{ borderColor: border }} />

            <Box>
              <Typography sx={{
                fontSize: '0.82rem', fontWeight: 700,
                color: isDark ? '#94A3B8' : '#475569',
                mb: 1.25, letterSpacing: '0.04em',
                fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                direction: 'rtl',
              }}>
                دەقی هێدەری وەسڵی کاشێر (Receipt Header Text)
              </Typography>
              <TextField 
                fullWidth
                size="small"
                variant="outlined"
                value={receiptHeader}
                onChange={(e) => setReceiptHeader(e.target.value)}
                placeholder="ناوی کۆمپانیا بنووسە بۆ وەسڵی કાشێر..."
                sx={{
                  '& .MuiOutlinedInput-root': {
                    bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
                    borderRadius: '12px',
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    '& fieldset': { borderColor: border },
                    '&:hover fieldset': { borderColor: '#3B82F6' },
                  },
                  '& input': { color: text, direction: 'rtl' }
                }}
              />
            </Box>
          </Box>

          {/* Save button */}
          <Button
            variant="contained"
            fullWidth
            disableElevation
            onClick={handleSave}
            startIcon={saved ? <CheckCircle2 size={17} /> : <Upload size={17} />}
            sx={{
              mt: 3.5, py: 1.5,
              fontWeight: 700, fontSize: '0.95rem',
              borderRadius: '13px',
              fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
              background: saved
                ? 'linear-gradient(135deg, #059669, #10B981)'
                : 'linear-gradient(135deg, #4F46E5, #3B82F6)',
              boxShadow: saved
                ? '0 6px 20px rgba(16,185,129,0.35)'
                : '0 6px 20px rgba(59,130,246,0.35)',
              transition: 'all 0.3s ease',
              '&:hover': {
                transform: 'translateY(-1px)',
                boxShadow: saved
                  ? '0 8px 24px rgba(16,185,129,0.45)'
                  : '0 8px 28px rgba(59,130,246,0.45)',
              },
            }}
          >
            {saved ? 'پاشکەوتکرا ✓' : 'پاشکەوتکردن'}
          </Button>

          {/* Helper note */}
          <Typography sx={{
            mt: 1.5, fontSize: '0.72rem', color: sub,
            textAlign: 'center',
            fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
          }}>
            وێنەکان لە براوزەرەکەت پاشکەوت دەکرێن و بۆ هەموو چاپکردنەکان بەکار دێن
          </Typography>
        </Paper>

        {/* ── RIGHT: A4 live preview ── */}
        <Paper elevation={0} sx={{
          bgcolor: cardBg,
          border: `1px solid ${border}`,
          borderRadius: '18px',
          p: { xs: 2.5, sm: 3.5 },
        }}>
          <Typography sx={{
            fontSize: '1rem', fontWeight: 700, color: text, mb: 2.5,
            fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
            direction: 'rtl',
          }}>
            پێشبینیکردنی A4
          </Typography>

          {/* A4 aspect ratio wrapper */}
          <Box sx={{
            width: '100%',
            aspectRatio: '1 / 1.414',
            bgcolor: '#FFFFFF',
            boxShadow: isDark
              ? '0 8px 40px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.05)'
              : '0 8px 40px rgba(0,0,0,0.12)',
            borderRadius: '6px',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            position: 'relative',
          }}>
            {/* Header area */}
            <Box sx={{
              width: '100%',
              minHeight: '12%',
              maxHeight: '18%',
              borderBottom: header ? 'none' : '1.5px dashed #E2E8F0',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
              bgcolor: header ? 'transparent' : '#F8FAFC',
            }}>
              {header ? (
                <img
                  src={header}
                  alt="هێدەر"
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              ) : (
                <Typography sx={{
                  fontSize: '0.6rem', color: '#CBD5E1', fontWeight: 600,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                  letterSpacing: '0.04em',
                }}>
                  هێدەر — وێنە بارنەکراوە
                </Typography>
              )}
            </Box>

            {/* Body placeholder */}
            <Box sx={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.6,
              p: 2,
            }}>
              {[100, 85, 92, 78, 88, 65].map((w, i) => (
                <Box key={i} sx={{
                  height: '6px',
                  width: `${w}%`,
                  bgcolor: '#F1F5F9',
                  borderRadius: '99px',
                }} />
              ))}
              <Box sx={{ mt: 1.5, display: 'flex', gap: 1, width: '100%' }}>
                {[55, 30].map((w, i) => (
                  <Box key={i} sx={{
                    height: '6px', width: `${w}%`,
                    bgcolor: '#EEF2FF', borderRadius: '99px',
                  }} />
                ))}
              </Box>
            </Box>

            {/* Footer area */}
            <Box sx={{
              width: '100%',
              minHeight: '10%',
              maxHeight: '16%',
              borderTop: footer ? 'none' : '1.5px dashed #E2E8F0',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
              bgcolor: footer ? 'transparent' : '#F8FAFC',
            }}>
              {footer ? (
                <img
                  src={footer}
                  alt="فووتەر"
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              ) : (
                <Typography sx={{
                  fontSize: '0.6rem', color: '#CBD5E1', fontWeight: 600,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                  letterSpacing: '0.04em',
                }}>
                  فووتەر — وێنە بارنەکراوە
                </Typography>
              )}
            </Box>
          </Box>

          {/* Legend */}
          <Box sx={{ display: 'flex', gap: 2, mt: 1.75, justifyContent: 'center', flexWrap: 'wrap' }}>
            {[
              { dot: header ? '#10B981' : '#CBD5E1', label: 'هێدەر' },
              { dot: '#E2E8F0',                      label: 'ناوەڕۆک' },
              { dot: footer ? '#10B981' : '#CBD5E1', label: 'فووتەر' },
            ].map(({ dot, label }) => (
              <Box key={label} sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: dot }} />
                <Typography sx={{
                  fontSize: '0.68rem', color: sub, fontWeight: 500,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                }}>
                  {label}
                </Typography>
              </Box>
            ))}
          </Box>
        </Paper>
      </Box>
    </Box>
  );
}
