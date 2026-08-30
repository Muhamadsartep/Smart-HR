import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Card, CardContent, Button, Stack, Chip, TextField,
  Dialog, DialogTitle, DialogContent, DialogActions, LinearProgress, Alert,
  Table, TableHead, TableRow, TableCell, TableBody, Skeleton, Tooltip,
  IconButton,
} from '@mui/material';
import {
  DownloadCloud, Upload, ShieldAlert, FileJson, RotateCcw,
  Clock, HardDrive, Download, RefreshCw,
} from 'lucide-react';
import { toast } from '../lib/toast';
import { backupApi, settingsApi, SavedBackupFile } from '../services/api';

const CONFIRM_WORD = 'دڵنیام';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

const SystemBackup: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [warningOpen, setWarningOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [lastResult, setLastResult] = useState<{
    counts?: Record<string, number>;
    error?: string;
  } | null>(null);

  const [savedBackups, setSavedBackups] = useState<SavedBackupFile[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const loadSavedBackups = useCallback(async () => {
    setLoadingSaved(true);
    try {
      const { backups } = await backupApi.listSaved();
      setSavedBackups(backups);
    } catch {
      // silently fail — directory may be empty on first run
    } finally {
      setLoadingSaved(false);
    }
  }, []);

  const [backupPath, setBackupPath] = useState('');
  const [backupTime, setBackupTime] = useState('00:00');
  const [retentionDays, setRetentionDays] = useState(30);
  const [savingPath, setSavingPath] = useState(false);
  const [pathLoading, setPathLoading] = useState(true);

  useEffect(() => {
    const loadPath = async () => {
      try {
        const { backupDirectoryPath, backupTime, retentionDays } = await settingsApi.getBackupConfig();
        setBackupPath(backupDirectoryPath);
        setBackupTime(backupTime || '00:00');
        setRetentionDays(retentionDays ?? 30);
      } catch (err) {
        toast.error('هەڵە لە هێنانی ڕێڕەوی باکئەپ');
      } finally {
        setPathLoading(false);
      }
    };
    loadPath();
    loadSavedBackups();
  }, [loadSavedBackups]);

  /* ── Download fresh backup to browser ───────────────────────────── */
  const handleDownload = async () => {
    try {
      toast.success('داگرتن دەستی پێکرد، چاوەڕێ بکە...');
      await backupApi.triggerExportDownload();
      toast.success('باکئەپ داگیرا (سەیری فایلی داگیراوی وێبگەڕەکەت بکە)');
    } catch (err: any) {
      toast.error(err.message || 'هەڵە لە داگرتن');
    }
  };

  /* ── Download a saved backup file ───────────────────────────────── */
  const handleDownloadSaved = async (filename: string) => {
    try {
      toast.success('داگرتن دەستی پێکرد، چاوەڕێ بکە...');
      await backupApi.triggerSavedDownload(filename);
      toast.success('فایلی باکئەپ داگیرا');
    } catch (err: any) {
      toast.error(err.message || 'هەڵە لە داگرتنی فایل');
    }
  };

  const handleSavePath = async () => {
    setSavingPath(true);
    try {
      const res = await settingsApi.updateBackupConfig(backupPath, backupTime, retentionDays);
      setBackupPath(res.backupDirectoryPath);
      setBackupTime(res.backupTime);
      setRetentionDays(res.retentionDays);
      toast.success('ڕێکخستنەکانی باکئەپ نوێکرایەوە');
    } catch (err: any) {
      toast.error(err.message || 'هەڵە لە گۆڕینی ڕێڕەوی باکئەپ');
    } finally {
      setSavingPath(false);
    }
  };

  /* ── Restore (after explicit warning + typed confirm) ────────────── */
  const handleRestoreClick = () => {
    setConfirmText('');
    setWarningOpen(true);
  };

  const proceedToFilePick = () => {
    setWarningOpen(false);
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRestoring(true);
    setLastResult(null);
    try {
      const json = await backupApi.restore(file);
      setLastResult({ counts: json.counts });
      toast.success('گەڕاندنەوەی داتا بە سەرکەوتوویی تەواو بوو');
    } catch (err: any) {
      setLastResult({ error: err.message || 'هەڵە لە گەڕاندنەوە' });
      toast.error(err.message || 'هەڵە لە گەڕاندنەوە');
    } finally {
      setRestoring(false);
    }
  };

  const confirmEnabled = confirmText.trim() === CONFIRM_WORD;

  const totalPages = Math.ceil(savedBackups.length / pageSize);
  const paginatedBackups = savedBackups.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 980, mx: 'auto' }} dir="rtl">
      <Stack direction="row" alignItems="center" spacing={1.5} mb={3}>
        <Box
          sx={{
            width: 44, height: 44, borderRadius: '14px',
            display: 'grid', placeItems: 'center',
            bgcolor: 'rgba(99,102,241,0.12)', color: '#6366F1',
          }}
        >
          <ShieldAlert size={22} />
        </Box>
        <Box>
          <Typography variant="h5" fontWeight={700}>
            باکئەپ و پاراستن
          </Typography>
          <Typography variant="body2" color="text.secondary">
            داکێشان و گەڕاندنەوەی داتای سیستەم بە شێوەیەکی پارێزراو
          </Typography>
        </Box>
      </Stack>

      {/* ── Settings card ──────────────────────────────────────── */}
      <Card
        sx={{
          mb: 3, borderRadius: 4,
          boxShadow: '0 1px 2px rgba(15,23,42,0.04), 0 8px 32px rgba(15,23,42,0.06)',
          border: '1px solid rgba(15,23,42,0.06)',
        }}
      >
        <CardContent sx={{ p: { xs: 2.5, md: 3.5 } }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} alignItems="flex-start">
            <Box
              sx={{
                width: 56, height: 56, borderRadius: '18px',
                display: 'grid', placeItems: 'center', flexShrink: 0,
                bgcolor: 'rgba(59,130,246,0.12)', color: '#3B82F6',
              }}
            >
              <HardDrive size={28} />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
              <Typography variant="h6" fontWeight={700} mb={0.5}>
                ڕێکخستنەکانی باکئەپ
              </Typography>
              <Typography variant="body2" color="text.secondary" mb={2.5}>
                ڕێڕەوی هەڵگرتن، کاتی باکئەپ، و ماوەی هێشتنەوەی فایلەکان دیاری بکە.
              </Typography>
              
              {pathLoading ? (
                <Skeleton variant="rounded" height={180} width="100%" />
              ) : (
                <Stack spacing={2.5}>
                  <Box>
                    <Typography variant="body2" fontWeight={600} mb={1}>ڕێڕەوی هەڵگرتن (نموونە: D:\Backups)</Typography>
                    <TextField 
                      fullWidth 
                      value={backupPath} 
                      onChange={e => setBackupPath(e.target.value)} 
                      placeholder="C:\backups"
                      InputProps={{ sx: { borderRadius: 3, fontFamily: 'monospace', textAlign: 'left' }, dir: 'ltr' }}
                      size="small"
                    />
                  </Box>
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="body2" fontWeight={600} mb={1}>کاتی ڕۆژانە (بە کاتی ناوخۆ)</Typography>
                      <TextField 
                        fullWidth 
                        type="time"
                        value={backupTime} 
                        onChange={e => setBackupTime(e.target.value)} 
                        InputProps={{ sx: { borderRadius: 3 } }}
                        size="small"
                      />
                    </Box>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="body2" fontWeight={600} mb={1}>ماوەی هێشتنەوە (ڕۆژ)</Typography>
                      <TextField 
                        fullWidth 
                        type="number"
                        value={retentionDays} 
                        onChange={e => setRetentionDays(Number(e.target.value))} 
                        InputProps={{ sx: { borderRadius: 3 } }}
                        size="small"
                        inputProps={{ min: 1, max: 365 }}
                      />
                    </Box>
                  </Stack>
                  <Box display="flex" justifyContent="flex-end" pt={1}>
                    <Button
                      variant="contained"
                      onClick={handleSavePath}
                      disabled={savingPath || !backupPath.trim() || retentionDays < 1}
                      sx={{
                        borderRadius: 3, px: 4, py: 1.2, textTransform: 'none', fontWeight: 600,
                        bgcolor: '#3B82F6', width: { xs: '100%', sm: 'auto' },
                        '&:hover': { bgcolor: '#2563EB' },
                      }}
                    >
                      {savingPath ? 'خەزن دەکرێت...' : 'پاشەکەوتکردنی ڕێکخستنەکان'}
                    </Button>
                  </Box>
                </Stack>
              )}
            </Box>
          </Stack>
        </CardContent>
      </Card>

      {/* ── Manual backup card ──────────────────────────────────────── */}
      <Card
        sx={{
          mb: 3, borderRadius: 4,
          boxShadow: '0 1px 2px rgba(15,23,42,0.04), 0 8px 32px rgba(15,23,42,0.06)',
          border: '1px solid rgba(15,23,42,0.06)',
        }}
      >
        <CardContent sx={{ p: { xs: 2.5, md: 3.5 } }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} alignItems="flex-start">
            <Box
              sx={{
                width: 56, height: 56, borderRadius: '18px',
                display: 'grid', placeItems: 'center', flexShrink: 0,
                bgcolor: 'rgba(16,185,129,0.12)', color: '#10B981',
              }}
            >
              <DownloadCloud size={28} />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h6" fontWeight={700} mb={0.5}>
                داگرتنی باکئەپی تەواو
              </Typography>
              <Typography variant="body2" color="text.secondary" mb={2.5}>
                هەموو داتای کرێکاران، مووچە، مۆڵەت، ئامادەبوون، شیفت و ڕێکخستنەکان وەک یەک فایلی JSON
                دادەگیرێت. ئەم فایلە دەتوانیت لە شوێنێکی پارێزراودا بیپارێزیت.
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={2}>
                <Chip size="small" label="کرێکاران" />
                <Chip size="small" label="مووچە" />
                <Chip size="small" label="مۆڵەت" />
                <Chip size="small" label="ئامادەبوون" />
                <Chip size="small" label="شیفت" />
                <Chip size="small" label="بەشەکان" />
              </Stack>
              <Button
                variant="contained"
                size="large"
                startIcon={<DownloadCloud size={20} />}
                onClick={handleDownload}
                sx={{
                  borderRadius: 999, px: 3, py: 1.2, textTransform: 'none', fontWeight: 600,
                  bgcolor: '#10B981',
                  '&:hover': { bgcolor: '#059669' },
                }}
              >
                داگرتنی باکئەپ
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      {/* ── Auto-saved backups list ──────────────────────────────────── */}
      <Card
        sx={{
          mb: 3, borderRadius: 4,
          boxShadow: '0 1px 2px rgba(15,23,42,0.04), 0 8px 32px rgba(15,23,42,0.06)',
          border: '1px solid rgba(99,102,241,0.12)',
        }}
      >
        <CardContent sx={{ p: { xs: 2.5, md: 3.5 } }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" mb={2.5}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box
                sx={{
                  width: 40, height: 40, borderRadius: '14px',
                  display: 'grid', placeItems: 'center',
                  bgcolor: 'rgba(99,102,241,0.12)', color: '#6366F1',
                }}
              >
                <Clock size={20} />
              </Box>
              <Box>
                <Typography variant="h6" fontWeight={700}>
                  باکئەپی ئۆتۆماتیکی
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  هەموو ڕۆژێک لە کاتژمێر ٢ی بەیانی — پاراستنی ٣٠ ڕۆژ
                </Typography>
              </Box>
            </Stack>
            <Tooltip title="نوێکردنەوەی لیست">
              <span>
                <IconButton onClick={loadSavedBackups} disabled={loadingSaved} size="small">
                  <RefreshCw size={16} />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>

          {loadingSaved ? (
            <Stack spacing={1}>
              {[1, 2, 3].map(i => <Skeleton key={i} variant="rounded" height={48} />)}
            </Stack>
          ) : savedBackups.length === 0 ? (
            <Box
              sx={{
                py: 4, textAlign: 'center', borderRadius: 3,
                bgcolor: 'rgba(99,102,241,0.04)',
                border: '1px dashed rgba(99,102,241,0.2)',
              }}
            >
              <HardDrive size={32} color="#9CA3AF" style={{ marginBottom: 8 }} />
              <Typography variant="body2" color="text.secondary">
                هیچ باکئەپێکی پاراستراو نەدۆزرایەوە. یەکەمین باکئەپی ئۆتۆماتیکی لە کاتژمێر ٢ی بەیانیدا ئەنجام دەدرێت.
              </Typography>
            </Box>
          ) : (
            <>
              <Box sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700, color: '#6B7280', fontSize: 12 }}>ناوی فایل</TableCell>
                    <TableCell sx={{ fontWeight: 700, color: '#6B7280', fontSize: 12 }}>جۆر</TableCell>
                    <TableCell sx={{ fontWeight: 700, color: '#6B7280', fontSize: 12 }}>قەبارە</TableCell>
                    <TableCell sx={{ fontWeight: 700, color: '#6B7280', fontSize: 12 }}>بەرواری دروستکردن</TableCell>
                    <TableCell sx={{ fontWeight: 700, color: '#6B7280', fontSize: 12 }} align="center">داگرتن</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paginatedBackups.map(backup => (
                    <TableRow
                      key={backup.filename}
                      hover
                      sx={{ '&:last-child td': { border: 0 } }}
                    >
                      <TableCell sx={{ fontSize: 13, fontFamily: 'monospace', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {backup.filename}
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={backup.type === 'auto' ? 'ئۆتۆماتیک' : 'دەستی'}
                          sx={{
                            fontSize: 11, fontWeight: 600, borderRadius: '6px',
                            bgcolor: backup.type === 'auto' ? 'rgba(99,102,241,0.1)' : 'rgba(16,185,129,0.1)',
                            color: backup.type === 'auto' ? '#6366F1' : '#10B981',
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ fontSize: 13, color: '#374151' }}>
                        {formatBytes(backup.sizeBytes)}
                      </TableCell>
                      <TableCell sx={{ fontSize: 13, color: '#374151', whiteSpace: 'nowrap' }}>
                        {formatDate(backup.modifiedAt)}
                      </TableCell>
                      <TableCell align="center">
                        <Tooltip title="داگرتنی ئەم فایلە">
                          <IconButton
                            size="small"
                            onClick={() => handleDownloadSaved(backup.filename)}
                            sx={{ color: '#6366F1' }}
                          >
                            <Download size={16} />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>

            <Stack direction={{ xs: 'column', sm: 'row' }} alignItems="center" justifyContent="space-between" mt={2.5} spacing={2}>
              <Typography variant="body2" color="text.secondary" fontWeight={500}>
                کۆی گشتی: {savedBackups.length} باکئەپ
              </Typography>
              <Stack direction="row" alignItems="center" spacing={3}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography variant="body2" color="text.secondary">بڕ لە پەڕەیەکدا:</Typography>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    style={{
                      padding: '4px 12px', borderRadius: '8px', border: '1px solid #E5E7EB',
                      outline: 'none', backgroundColor: '#fff', cursor: 'pointer', fontFamily: 'inherit',
                      fontSize: '14px', color: '#374151',
                    }}
                  >
                    <option value={5}>٥</option>
                    <option value={10}>١٠</option>
                    <option value={20}>٢٠</option>
                    <option value={50}>٥٠</option>
                  </select>
                </Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Button 
                    size="small" 
                    variant="outlined" 
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    sx={{ borderRadius: 2, textTransform: 'none' }}
                  >
                    پێشوو
                  </Button>
                  <Typography variant="body2" color="text.secondary" sx={{ minWidth: 70, textAlign: 'center' }}>
                    {currentPage} / {totalPages || 1}
                  </Typography>
                  <Button 
                    size="small" 
                    variant="outlined" 
                    disabled={currentPage >= totalPages || totalPages === 0}
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    sx={{ borderRadius: 2, textTransform: 'none' }}
                  >
                    دواتر
                  </Button>
                </Stack>
              </Stack>
            </Stack>
            </>
          )}
        </CardContent>
      </Card>

      {/* ── Restore card (danger) ───────────────────────────────────── */}
      <Card
        sx={{
          borderRadius: 4,
          boxShadow: '0 1px 2px rgba(15,23,42,0.04), 0 8px 32px rgba(15,23,42,0.06)',
          border: '1px solid rgba(239,68,68,0.18)',
          bgcolor: 'rgba(239,68,68,0.02)',
        }}
      >
        <CardContent sx={{ p: { xs: 2.5, md: 3.5 } }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} alignItems="flex-start">
            <Box
              sx={{
                width: 56, height: 56, borderRadius: '18px',
                display: 'grid', placeItems: 'center', flexShrink: 0,
                bgcolor: 'rgba(239,68,68,0.12)', color: '#EF4444',
              }}
            >
              <RotateCcw size={28} />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h6" fontWeight={700} mb={0.5}>
                گەڕاندنەوەی داتا لە فایلی باکئەپ
              </Typography>
              <Typography variant="body2" color="text.secondary" mb={2.5}>
                ئەم کارە تەواوی داتای ئێستای سیستەم دەسڕێتەوە و لە جێگایدا داتاکانی ناو فایلەکە
                دادەنێت. تەنها ئەدمینەکان ڕێگاپێدراون.
              </Typography>
              <Button
                variant="outlined"
                size="large"
                color="error"
                startIcon={<Upload size={20} />}
                onClick={handleRestoreClick}
                disabled={restoring}
                sx={{
                  borderRadius: 999, px: 3, py: 1.2, textTransform: 'none', fontWeight: 600,
                  borderColor: '#EF4444', color: '#EF4444',
                  '&:hover': { bgcolor: 'rgba(239,68,68,0.06)', borderColor: '#DC2626' },
                }}
              >
                {restoring ? 'گەڕاندنەوە…' : 'گەڕاندنەوەی داتا'}
              </Button>
              {restoring && <LinearProgress sx={{ mt: 2, borderRadius: 2 }} color="error" />}

              {lastResult?.counts && (
                <Alert severity="success" sx={{ mt: 3, borderRadius: 3 }} icon={<FileJson size={20} />}>
                  <Typography fontWeight={700} mb={0.5}>
                    گەڕاندنەوە سەرکەوتوو بوو
                  </Typography>
                  <Box component="ul" sx={{ m: 0, pr: 2.5, fontSize: 13 }}>
                    {Object.entries(lastResult.counts).map(([k, v]) => (
                      <li key={k}>{k}: {v}</li>
                    ))}
                  </Box>
                </Alert>
              )}
              {lastResult?.error && (
                <Alert severity="error" sx={{ mt: 3, borderRadius: 3 }}>{lastResult.error}</Alert>
              )}
            </Box>
          </Stack>
        </CardContent>
      </Card>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        style={{ display: 'none' }}
        onChange={handleFileSelected}
      />

      {/* ── Danger confirmation modal ───────────────────────────────── */}
      <Dialog
        open={warningOpen}
        onClose={() => setWarningOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 5,
            border: '1px solid rgba(239,68,68,0.24)',
            overflow: 'hidden',
          },
        }}
      >
        <Box sx={{ bgcolor: 'rgba(239,68,68,0.08)', px: 3, py: 2.5 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 40, height: 40, borderRadius: '12px',
                display: 'grid', placeItems: 'center',
                bgcolor: '#EF4444', color: '#fff',
              }}
            >
              <ShieldAlert size={22} />
            </Box>
            <DialogTitle sx={{ p: 0, fontWeight: 700, color: '#B91C1C' }}>
              ئاگادارییەکی مەترسیدار
            </DialogTitle>
          </Stack>
        </Box>
        <DialogContent dividers sx={{ p: 3 }}>
          <Typography variant="body1" sx={{ lineHeight: 1.9, mb: 2.5 }}>
            ئاگادارییەکی مەترسیدار: گەڕاندنەوەی ئەم فایلە تەواوی داتاکانی ئێستای سیستەمەکە دەسڕێتەوە
            و داتاکانی ناو فایلەکە دەخاتە شوێنی. ئایا بەتەواوی دڵنیایت؟
          </Typography>
          <Typography variant="body2" color="text.secondary" mb={1}>
            بۆ بەردەوامبوون، بنووسە: <Box component="span" sx={{ fontWeight: 700, color: '#B91C1C' }}>{CONFIRM_WORD}</Box>
          </Typography>
          <TextField
            fullWidth
            value={confirmText}
            onChange={e => setConfirmText(e.target.value)}
            placeholder={CONFIRM_WORD}
            autoFocus
            sx={{
              '& .MuiOutlinedInput-root': {
                borderRadius: 3,
                bgcolor: '#fff',
                '& fieldset': { borderColor: 'rgba(239,68,68,0.3)' },
                '&:hover fieldset': { borderColor: '#EF4444' },
                '&.Mui-focused fieldset': { borderColor: '#EF4444' },
              },
            }}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2.5, gap: 1 }}>
          <Button
            onClick={() => setWarningOpen(false)}
            sx={{ borderRadius: 999, textTransform: 'none', px: 2.5, fontWeight: 600 }}
          >
            هەڵوەشاندنەوە
          </Button>
          <Button
            onClick={proceedToFilePick}
            disabled={!confirmEnabled}
            variant="contained"
            color="error"
            sx={{
              borderRadius: 999, textTransform: 'none', px: 3, fontWeight: 700,
              bgcolor: '#EF4444',
              '&:hover': { bgcolor: '#DC2626' },
            }}
          >
            دڵنیام، فایل هەڵبژێرە
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default SystemBackup;
