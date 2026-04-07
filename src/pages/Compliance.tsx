import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Box, Typography, Paper, Grid, TextField, InputAdornment,
  MenuItem, Select, FormControl, InputLabel, Chip, IconButton,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Button, Tooltip, Dialog, DialogTitle, DialogContent, DialogActions,
  Menu, ListItemIcon, ListItemText, CircularProgress, Alert, Skeleton,
} from '@mui/material';
import { useLanguage } from '../contexts/LanguageContext';
import {
  Search, Filter, AlertTriangle, CheckCircle, FileText,
  Download, MoreVertical, Shield, AlertCircle, PlusCircle, X,
  Trash2, RefreshCw, Upload, Eye,
} from 'lucide-react';
import { alpha } from '@mui/material/styles';
import { format, parseISO } from 'date-fns';
import jsPDF from 'jspdf';
import { licensesApi, employeesApi } from '../services/api';

// ─── Types ───────────────────────────────────────────────────────────────────

interface LicenseRow {
  id: string;
  licenseType: string;
  licenseNumber: string;
  issuingAuthority: string | null;
  issueDate: string;
  expiryDate: string;
  notes: string | null;
  documentUrl: string | null;
  status: 'Active' | 'Expiring Soon' | 'Expired';
  employee: {
    id: string;
    firstName: string;
    lastName: string;
    jobTitle: string;
    department: { id: string; name: string } | null;
  };
}

interface EmployeeOption {
  id: string;
  firstName: string;
  lastName: string;
  jobTitle: string;
  department: { id: string; name: string };
}

// ─── Stat Card ───────────────────────────────────────────────────────────────

const StatCard = ({ title, value, icon, color, subtitle, loading }: {
  title: string; value: string | number; icon: React.ReactNode;
  color: string; subtitle?: string; loading?: boolean;
}) => (
  <Paper sx={{ p: 3, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
      <Box>
        <Typography variant="subtitle2" color="text.secondary" gutterBottom>{title}</Typography>
        {loading
          ? <Skeleton width={60} height={48} />
          : <Typography variant="h4" fontWeight="bold">{value}</Typography>}
      </Box>
      <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: `${color}15`, color }}>{icon}</Box>
    </Box>
    {subtitle && <Typography variant="caption" color="text.secondary">{subtitle}</Typography>}
  </Paper>
);

// ─── PDF Generation ───────────────────────────────────────────────────────────

function downloadLicensePDF(license: LicenseRow) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const cert = document.createElement('div');
  cert.style.cssText = [
    'position:fixed', 'top:-9999px', 'left:-9999px',
    'width:680px', 'padding:40px',
    "font-family:'Segoe UI',Tahoma,Arial,sans-serif",
    'direction:rtl', 'background:#ffffff',
  ].join(';');

  const statusColor =
    license.status === 'Active' ? '#10b981' :
    license.status === 'Expiring Soon' ? '#f59e0b' : '#ef4444';

  cert.innerHTML = `
    <div style="background:#1e293b;color:#fff;padding:28px;text-align:center;border-radius:10px;margin-bottom:28px;">
      <div style="font-size:13px;letter-spacing:2px;opacity:0.7;margin-bottom:6px;">مێژووی شاری پزیشکی گەرمیان</div>
      <div style="font-size:24px;font-weight:700;">بڕوانامەی مۆڵەتنامە</div>
      <div style="font-size:12px;opacity:0.6;margin-top:6px;">Garmyan Medical City — License Certificate</div>
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:24px;">
      <tr style="background:#f8fafc;">
        <td style="padding:12px 16px;border:1px solid #e2e8f0;font-weight:700;width:38%;color:#374151;">ناوی کارمەند</td>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;">${license.employee.firstName} ${license.employee.lastName}</td>
      </tr>
      <tr>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;font-weight:700;color:#374151;">پیشەی کار</td>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;">${license.employee.jobTitle}</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:12px 16px;border:1px solid #e2e8f0;font-weight:700;color:#374151;">بەش</td>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;">${license.employee.department?.name ?? '—'}</td>
      </tr>
      <tr>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;font-weight:700;color:#374151;">جۆری مۆڵەتنامە</td>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;">${license.licenseType}</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:12px 16px;border:1px solid #e2e8f0;font-weight:700;color:#374151;">ژمارەی مۆڵەتنامە</td>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;font-family:monospace;">${license.licenseNumber}</td>
      </tr>
      ${license.issuingAuthority ? `
      <tr>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;font-weight:700;color:#374151;">دەرکردنی لایەن</td>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;">${license.issuingAuthority}</td>
      </tr>` : ''}
      <tr style="background:#f8fafc;">
        <td style="padding:12px 16px;border:1px solid #e2e8f0;font-weight:700;color:#374151;">بەرواری دەرچوون</td>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;">${format(parseISO(license.issueDate), 'yyyy/MM/dd')}</td>
      </tr>
      <tr>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;font-weight:700;color:#374151;">بەرواری بەسەرچوون</td>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;">${format(parseISO(license.expiryDate), 'yyyy/MM/dd')}</td>
      </tr>
      <tr style="background:#f8fafc;">
        <td style="padding:12px 16px;border:1px solid #e2e8f0;font-weight:700;color:#374151;">بارودۆخ</td>
        <td style="padding:12px 16px;border:1px solid #e2e8f0;">
          <span style="background:${statusColor}20;color:${statusColor};padding:4px 12px;border-radius:999px;font-weight:600;font-size:13px;">
            ${license.status}
          </span>
        </td>
      </tr>
    </table>

    <div style="border-top:1px solid #e2e8f0;padding-top:16px;text-align:center;color:#94a3b8;font-size:11px;">
      Generated: ${format(new Date(), 'yyyy/MM/dd HH:mm')} — Garmyan Medical City HRIS
    </div>
  `;

  document.body.appendChild(cert);

  doc.html(cert, {
    callback: (pdf) => {
      pdf.save(`license-${license.licenseNumber}.pdf`);
      document.body.removeChild(cert);
    },
    x: 10,
    y: 10,
    width: 190,
    windowWidth: 760,
    autoPaging: 'text',
  });
}

// ─── Add License Modal ────────────────────────────────────────────────────────

const BLANK_FORM = {
  employeeId: '',
  licenseType: '',
  licenseNumber: '',
  issuingAuthority: '',
  issueDate: '',
  expiryDate: '',
  notes: '',
};

interface AddLicenseModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (license: LicenseRow) => void;
  employees: EmployeeOption[];
  isRTL: boolean;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AddLicenseModal({ open, onClose, onSaved, employees, isRTL }: AddLicenseModalProps) {
  const [form, setForm] = useState(BLANK_FORM);
  const [errors, setErrors] = useState<Partial<typeof BLANK_FORM>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const set = (key: keyof typeof BLANK_FORM) => (
    e: React.ChangeEvent<HTMLInputElement | { value: unknown }>
  ) => {
    setForm(prev => ({ ...prev, [key]: e.target.value as string }));
    if (errors[key]) setErrors(prev => ({ ...prev, [key]: '' }));
    if (saveError) setSaveError('');
  };

  const handleFileSelect = (file: File | undefined | null) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setFileError('باری فایلەکە زیاتر لە 5MB ە — فایلێکی بچووکتر هەڵبژێرە');
      return;
    }
    setFileError('');
    setUploadFile(file);
  };

  const validate = () => {
    const next: Partial<typeof BLANK_FORM> = {};
    if (!form.employeeId) next.employeeId = 'پێویستە';
    if (!form.licenseType.trim()) next.licenseType = 'پێویستە';
    if (!form.licenseNumber.trim()) next.licenseNumber = 'پێویستە';
    if (!form.issueDate) next.issueDate = 'پێویستە';
    if (!form.expiryDate) next.expiryDate = 'پێویستە';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    setSaveError('');
    try {
      let documentUrl: string | undefined;
      if (uploadFile) {
        documentUrl = await toBase64(uploadFile);
      }
      const created = await licensesApi.create({
        employeeId: form.employeeId,
        licenseType: form.licenseType.trim(),
        licenseNumber: form.licenseNumber.trim(),
        issuingAuthority: form.issuingAuthority.trim() || undefined,
        issueDate: form.issueDate,
        expiryDate: form.expiryDate,
        notes: form.notes.trim() || undefined,
        documentUrl,
      });
      onSaved(created);
      setForm(BLANK_FORM);
      setErrors({});
      setUploadFile(null);
      setFileError('');
    } catch (err: any) {
      setSaveError(err.message || 'تووشی هەڵەیەک بوو');
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    setForm(BLANK_FORM);
    setErrors({});
    setSaveError('');
    setUploadFile(null);
    setFileError('');
    setIsDragging(false);
    onClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth
      dir={isRTL ? 'rtl' : 'ltr'}
      PaperProps={{ sx: { borderRadius: '12px' } }}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 700, fontSize: '1.05rem' }}>
        زیادکردنی مۆڵەتنامەی نوێ
        <IconButton size="small" onClick={handleClose} sx={{ color: 'text.secondary' }}>
          <X size={18} />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        {saveError && <Alert severity="error" sx={{ mb: 2 }}>{saveError}</Alert>}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pt: 0.5 }}>

          {/* ناوی کارمەند */}
          <FormControl fullWidth size="small" error={!!errors.employeeId}>
            <InputLabel>ناوی کارمەند</InputLabel>
            <Select value={form.employeeId} label="ناوی کارمەند"
              onChange={e => setForm(prev => ({ ...prev, employeeId: e.target.value as string }))}>
              {employees.map(emp => (
                <MenuItem key={emp.id} value={emp.id}>
                  {emp.firstName} {emp.lastName}
                  <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                    — {emp.department?.name}
                  </Typography>
                </MenuItem>
              ))}
            </Select>
            {errors.employeeId && (
              <Typography variant="caption" color="error" sx={{ mt: 0.5, mx: 1.75 }}>{errors.employeeId}</Typography>
            )}
          </FormControl>

          {/* جۆری مۆڵەتنامە */}
          <TextField fullWidth size="small" label="جۆری مۆڵەتنامە"
            placeholder="وەک: مۆڵەتی پزیشکی، بڕوانامەی نەشتەرگەری…"
            value={form.licenseType} onChange={set('licenseType')}
            error={!!errors.licenseType} helperText={errors.licenseType} />

          {/* ژمارەی مۆڵەتنامە */}
          <TextField fullWidth size="small" label="ژمارەی مۆڵەتنامە"
            placeholder="وەک: MD-12345678"
            value={form.licenseNumber} onChange={set('licenseNumber')}
            error={!!errors.licenseNumber} helperText={errors.licenseNumber}
            inputProps={{ style: { fontFamily: 'monospace' } }} />

          {/* دەرکردنی لایەن */}
          <TextField fullWidth size="small" label="دەرکردنی لایەن (ئارەزوومەندانە)"
            placeholder="وەک: وەزارەتی تەندروستی"
            value={form.issuingAuthority} onChange={set('issuingAuthority')} />

          {/* Dates — side by side */}
          <Box sx={{ display: 'flex', gap: 2 }}>
            <TextField fullWidth size="small" type="date" label="بەرواری دەرچوون"
              InputLabelProps={{ shrink: true }}
              value={form.issueDate} onChange={set('issueDate')}
              error={!!errors.issueDate} helperText={errors.issueDate} />
            <TextField fullWidth size="small" type="date" label="بەرواری بەسەرچوون"
              InputLabelProps={{ shrink: true }}
              value={form.expiryDate} onChange={set('expiryDate')}
              error={!!errors.expiryDate} helperText={errors.expiryDate}
              inputProps={{ min: form.issueDate || undefined }} />
          </Box>

          {/* ─── Upload Zone ─────────────────────────────────────────── */}
          <Box>
            <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary', mb: 1, display: 'block' }}>
              هاوپێچکردنی بەڵگەنامە
            </Typography>

            {/* Drop zone */}
            <Box
              onClick={() => !uploadFile && fileInputRef.current?.click()}
              onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={e => { e.preventDefault(); setIsDragging(false); }}
              onDrop={e => {
                e.preventDefault();
                setIsDragging(false);
                handleFileSelect(e.dataTransfer.files[0]);
              }}
              sx={{
                border: '2px dashed',
                borderColor: isDragging ? 'primary.main' : fileError ? 'error.main' : 'divider',
                borderRadius: '10px',
                p: uploadFile ? 1.5 : 3,
                textAlign: 'center',
                cursor: uploadFile ? 'default' : 'pointer',
                bgcolor: theme =>
                  isDragging
                    ? alpha(theme.palette.primary.main, 0.06)
                    : uploadFile
                    ? alpha(theme.palette.success.main, 0.05)
                    : 'background.paper',
                transition: 'all 0.2s ease',
                ...(!uploadFile && {
                  '&:hover': {
                    borderColor: 'primary.main',
                    bgcolor: theme => alpha(theme.palette.primary.main, 0.04),
                  },
                }),
              }}
            >
              {uploadFile ? (
                /* ── File selected ──────────────────────────── */
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1 }}>
                  {/* Icon: PDF or image */}
                  <Box sx={{
                    width: 36, height: 36, flexShrink: 0, borderRadius: '8px',
                    bgcolor: theme => alpha(
                      uploadFile.type === 'application/pdf'
                        ? theme.palette.error.main
                        : theme.palette.info.main, 0.12),
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <FileText size={18}
                      color={uploadFile.type === 'application/pdf' ? '#ef4444' : '#3b82f6'} />
                  </Box>

                  {/* Name + size */}
                  <Box sx={{ flex: 1, overflow: 'hidden', textAlign: isRTL ? 'right' : 'left' }}>
                    <Typography variant="body2" fontWeight={600}
                      sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {uploadFile.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {formatBytes(uploadFile.size)}
                    </Typography>
                  </Box>

                  {/* Change / remove */}
                  <Tooltip title="گۆڕانکاری / سڕینەوە">
                    <IconButton size="small"
                      onClick={e => { e.stopPropagation(); setUploadFile(null); setFileError(''); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                      sx={{
                        width: 28, height: 28, flexShrink: 0,
                        color: 'text.secondary',
                        '&:hover': { color: 'error.main', bgcolor: theme => alpha(theme.palette.error.main, 0.08) },
                      }}>
                      <X size={15} />
                    </IconButton>
                  </Tooltip>
                </Box>
              ) : (
                /* ── Empty / drop state ─────────────────────── */
                <Box sx={{ pointerEvents: 'none' }}>
                  <Box sx={{
                    width: 44, height: 44, borderRadius: '12px', mx: 'auto', mb: 1.5,
                    bgcolor: theme => alpha(theme.palette.primary.main, 0.08),
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Upload size={20} color="#3b82f6" strokeWidth={2} />
                  </Box>
                  <Typography variant="body2" fontWeight={600} sx={{ mb: 0.5 }}>
                    {isDragging ? 'لێرە بەجێبهێڵە…' : 'کلیک بکە یان فایل بکێشە ئێرە'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    PDF، JPG، PNG — باری زۆرینە 5MB
                  </Typography>
                </Box>
              )}
            </Box>

            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,image/*"
              style={{ display: 'none' }}
              onChange={e => {
                handleFileSelect(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {/* File size error */}
            {fileError && (
              <Typography variant="caption" color="error" sx={{ mt: 0.75, display: 'block' }}>
                {fileError}
              </Typography>
            )}
          </Box>

          {/* تێبینی */}
          <TextField fullWidth size="small" label="تێبینی (ئارەزوومەندانە)" multiline rows={2}
            value={form.notes} onChange={set('notes')} />

        </Box>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
        <Button variant="outlined" onClick={handleClose} color="inherit" disabled={saving}>
          پاشگەزبونەوە
        </Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}
          startIcon={saving ? <CircularProgress size={16} /> : <PlusCircle size={16} />}>
          {saving ? 'پاشەکەوتکردن…' : 'پاشەکەوتکردن'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ─── Row Action Menu (More / Delete) ─────────────────────────────────────────

function RowActionMenu({ license, onDeleted }: {
  license: LicenseRow;
  onDeleted: (id: string) => void;
}) {
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await licensesApi.delete(license.id);
      onDeleted(license.id);
    } catch {
    } finally {
      setDeleting(false);
      setAnchor(null);
    }
  };

  return (
    <>
      <IconButton size="small" onClick={e => setAnchor(e.currentTarget)} disabled={deleting}>
        {deleting ? <CircularProgress size={16} /> : <MoreVertical size={18} />}
      </IconButton>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}>
        {license.documentUrl && (
          <MenuItem
            onClick={() => {
              setAnchor(null);
              const a = document.createElement('a');
              a.href = license.documentUrl as string;
              a.download = `license-${license.licenseNumber}`;
              a.target = '_blank';
              a.click();
            }}
            sx={{ minWidth: 160 }}
          >
            <ListItemIcon sx={{ minWidth: 36 }}>
              <Eye size={16} />
            </ListItemIcon>
            <ListItemText>بینینی بەڵگەنامە</ListItemText>
          </MenuItem>
        )}
        <MenuItem onClick={handleDelete} sx={{ color: 'error.main', minWidth: 160 }}>
          <ListItemIcon sx={{ color: 'error.main', minWidth: 36 }}>
            <Trash2 size={16} />
          </ListItemIcon>
          <ListItemText>سڕینەوە</ListItemText>
        </MenuItem>
      </Menu>
    </>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function Compliance() {
  const { t, isRTL } = useLanguage();

  const [licenses, setLicenses] = useState<LicenseRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [downloading, setDownloading] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [addOpen, setAddOpen] = useState(false);

  // ── Load data ──────────────────────────────────────────────────────────────
  const loadLicenses = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await licensesApi.getAll();
      setLicenses(data);
    } catch (err: any) {
      setLoadError(err.message || 'Failed to load licenses');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLicenses();
    employeesApi.getAll().then(setEmployees).catch(() => {});
  }, [loadLicenses]);

  // ── Derived data ───────────────────────────────────────────────────────────
  const departments = [...new Set(licenses.map(l => l.employee?.department?.name).filter(Boolean))];

  const filtered = licenses.filter(l => {
    const name = `${l.employee?.firstName} ${l.employee?.lastName}`.toLowerCase();
    const matchSearch =
      name.includes(searchTerm.toLowerCase()) ||
      l.licenseNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.licenseType.toLowerCase().includes(searchTerm.toLowerCase());
    const matchDept = departmentFilter === 'All' || l.employee?.department?.name === departmentFilter;
    const matchStatus = statusFilter === 'All' || l.status === statusFilter;
    return matchSearch && matchDept && matchStatus;
  });

  const totalLicenses = licenses.length;
  const expiringSoon = licenses.filter(l => l.status === 'Expiring Soon').length;
  const expired = licenses.filter(l => l.status === 'Expired').length;
  const compliantCount = licenses.filter(l => l.status === 'Active').length;
  const complianceRate = totalLicenses > 0 ? Math.round((compliantCount / totalLicenses) * 100) : 0;

  const getStatusColor = (s: string) =>
    s === 'Active' ? 'success' : s === 'Expiring Soon' ? 'warning' : 'error';

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handleAdded = (license: LicenseRow) => {
    setLicenses(prev => [license, ...prev]);
    setAddOpen(false);
  };

  const handleDeleted = (id: string) => {
    setLicenses(prev => prev.filter(l => l.id !== id));
  };

  const handleDownload = async (license: LicenseRow) => {
    setDownloading(license.id);
    try {
      downloadLicensePDF(license);
    } finally {
      setTimeout(() => setDownloading(null), 1500);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>

      {/* Header */}
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" fontWeight="bold" gutterBottom>{t('compliance')}</Typography>
          <Typography variant="body1" color="text.secondary">
            Monitor staff certifications, licenses, and regulatory requirements.
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Tooltip title="Refresh">
            <IconButton onClick={loadLicenses} disabled={loading}
              sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '8px' }}>
              <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
            </IconButton>
          </Tooltip>
          <Button variant="contained" startIcon={<PlusCircle size={18} />} onClick={() => setAddOpen(true)}>
            {t('addLicense')}
          </Button>
        </Box>
      </Box>

      {/* Error banner */}
      {loadError && (
        <Alert severity="error" sx={{ mb: 3 }} action={
          <Button size="small" onClick={loadLicenses}>Retry</Button>
        }>{loadError}</Alert>
      )}

      {/* Stats Grid */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard loading={loading} title={t('overallCompliance')} value={`${complianceRate}%`}
            icon={<Shield size={24} />} color="#10b981"
            subtitle={`${compliantCount} / ${totalLicenses} ${t('activeLabel')}`} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard loading={loading} title={t('expiringSoon')} value={expiringSoon}
            icon={<AlertCircle size={24} />} color="#f59e0b" subtitle={t('withinNext30Days')} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard loading={loading} title={t('expiredLabel')} value={expired}
            icon={<AlertTriangle size={24} />} color="#ef4444" subtitle={t('actionRequiredImmediately')} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard loading={loading} title={t('totalLicenses')} value={totalLicenses}
            icon={<FileText size={24} />} color="#3b82f6" subtitle={t('acrossAllDepartments')} />
        </Grid>
      </Grid>

      {/* Filters */}
      <Paper sx={{ p: 2, mb: 3 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField fullWidth size="small" placeholder={t('searchStaffOrLicense')}
              value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
              InputProps={{ startAdornment: <InputAdornment position="start"><Search size={20} color="#94a3b8" /></InputAdornment> }} />
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <FormControl fullWidth size="small">
              <InputLabel>{t('department')}</InputLabel>
              <Select value={departmentFilter} label={t('department')} onChange={e => setDepartmentFilter(e.target.value)}>
                <MenuItem value="All">{t('allDepartments')}</MenuItem>
                {departments.map(d => <MenuItem key={d} value={d!}>{d}</MenuItem>)}
              </Select>
            </FormControl>
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <FormControl fullWidth size="small">
              <InputLabel>{t('status')}</InputLabel>
              <Select value={statusFilter} label={t('status')} onChange={e => setStatusFilter(e.target.value)}>
                <MenuItem value="All">{t('allStatuses')}</MenuItem>
                <MenuItem value="Active">{t('activeLabel')}</MenuItem>
                <MenuItem value="Expiring Soon">{t('expiringSoon')}</MenuItem>
                <MenuItem value="Expired">{t('expiredLabel')}</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid size={{ xs: 12, md: 2 }} sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="outlined" startIcon={<Filter size={18} />}
              onClick={() => { setSearchTerm(''); setDepartmentFilter('All'); setStatusFilter('All'); }}>
              {t('filters')}
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {/* Table */}
      <TableContainer component={Paper} sx={{ overflowX: 'auto' }}>
        <Table sx={{ minWidth: 860 }}>
          <TableHead>
            <TableRow>
              <TableCell>{t('employee')}</TableCell>
              <TableCell>{t('licenseType')}</TableCell>
              <TableCell>{t('licenseNumber')}</TableCell>
              <TableCell>{t('department')}</TableCell>
              <TableCell>{t('issueDate')}</TableCell>
              <TableCell>{t('expiryDate')}</TableCell>
              <TableCell>{t('status')}</TableCell>
              <TableCell align="right">{t('actions')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: 8 }).map((__, j) => (
                    <TableCell key={j}><Skeleton /></TableCell>
                  ))}
                </TableRow>
              ))
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ py: 8 }}>
                  <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, opacity: 0.5 }}>
                    <FileText size={48} />
                    <Typography variant="h6">
                      {licenses.length > 0 ? t('noResultsFound') : 'No licenses in the database yet'}
                    </Typography>
                    {licenses.length === 0 && (
                      <Button variant="outlined" size="small" startIcon={<PlusCircle size={16} />}
                        onClick={() => setAddOpen(true)}>
                        {t('addLicense')}
                      </Button>
                    )}
                  </Box>
                </TableCell>
              </TableRow>
            ) : (
              filtered.map(license => (
                <TableRow key={license.id} hover>
                  <TableCell>
                    <Box>
                      <Typography variant="subtitle2" fontWeight={600}>
                        {license.employee.firstName} {license.employee.lastName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {license.employee.jobTitle}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>{license.licenseType}</TableCell>
                  <TableCell>
                    <Typography variant="body2" fontFamily="monospace">{license.licenseNumber}</Typography>
                  </TableCell>
                  <TableCell>
                    {license.employee.department
                      ? <Chip label={license.employee.department.name} size="small" variant="outlined" />
                      : <Typography color="text.disabled">—</Typography>}
                  </TableCell>
                  <TableCell>{format(parseISO(license.issueDate), 'MMM d, yyyy')}</TableCell>
                  <TableCell>
                    <Typography variant="body2"
                      color={license.status === 'Expired' ? 'error.main' : license.status === 'Expiring Soon' ? 'warning.main' : 'text.primary'}
                      fontWeight={license.status !== 'Active' ? 600 : 400}>
                      {format(parseISO(license.expiryDate), 'MMM d, yyyy')}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={license.status}
                      color={getStatusColor(license.status) as any}
                      size="small"
                      icon={license.status === 'Active' ? <CheckCircle size={14} /> : license.status === 'Expired' ? <AlertTriangle size={14} /> : <AlertCircle size={14} />}
                    />
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Tooltip title="داگرتنی PDF">
                      <IconButton size="small" onClick={() => handleDownload(license)}
                        disabled={downloading === license.id}>
                        {downloading === license.id
                          ? <CircularProgress size={16} />
                          : <Download size={18} />}
                      </IconButton>
                    </Tooltip>
                    <RowActionMenu license={license} onDeleted={handleDeleted} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Add Modal */}
      <AddLicenseModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSaved={handleAdded}
        employees={employees}
        isRTL={isRTL}
      />
    </Box>
  );
}
