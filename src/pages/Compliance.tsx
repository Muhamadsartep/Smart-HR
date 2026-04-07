import React, { useState } from 'react';
import { 
  Box, 
  Typography, 
  Paper, 
  Grid, 
  TextField, 
  InputAdornment, 
  MenuItem, 
  Select, 
  FormControl, 
  InputLabel, 
  Chip,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Button,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import { useLanguage } from '../contexts/LanguageContext';
import { 
  Search, 
  Filter, 
  AlertTriangle, 
  CheckCircle, 
  FileText, 
  Download, 
  MoreVertical,
  Shield,
  AlertCircle,
  PlusCircle,
  X,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';

// ─── Types ──────────────────────────────────────────────────────────────────

interface License {
  id: string;
  employeeName: string;
  role: string;
  department: string;
  licenseType: string;
  licenseNumber: string;
  issueDate: string;
  expiryDate: string;
  status: 'Active' | 'Expiring Soon' | 'Expired';
}

// ─── Seed data ───────────────────────────────────────────────────────────────

const seedLicenses: License[] = [
  {
    id: '1',
    employeeName: 'Dr. Sarah Jenkins',
    role: 'Senior Cardiologist',
    department: 'Cardiology',
    licenseType: 'Medical License',
    licenseNumber: 'MD-12345678',
    issueDate: '2020-05-15',
    expiryDate: '2025-05-15',
    status: 'Active',
  },
  {
    id: '2',
    employeeName: 'Nurse John Doe',
    role: 'Registered Nurse',
    department: 'Emergency',
    licenseType: 'Nursing License',
    licenseNumber: 'RN-87654321',
    issueDate: '2021-08-10',
    expiryDate: '2024-08-10',
    status: 'Expiring Soon',
  },
  {
    id: '3',
    employeeName: 'Dr. Emily Chen',
    role: 'Pediatrician',
    department: 'Pediatrics',
    licenseType: 'Board Certification',
    licenseNumber: 'BC-11223344',
    issueDate: '2019-03-20',
    expiryDate: '2024-03-20',
    status: 'Expired',
  },
  {
    id: '4',
    employeeName: 'James Wilson',
    role: 'Radiology Tech',
    department: 'Radiology',
    licenseType: 'Radiation Safety',
    licenseNumber: 'RS-99887766',
    issueDate: '2022-01-15',
    expiryDate: '2025-01-15',
    status: 'Active',
  },
  {
    id: '5',
    employeeName: 'Maria Garcia',
    role: 'Head Nurse',
    department: 'ICU',
    licenseType: 'ACLS Certification',
    licenseNumber: 'ACLS-554433',
    issueDate: '2023-06-01',
    expiryDate: '2025-06-01',
    status: 'Active',
  },
];

const EMPLOYEE_OPTIONS = [
  'Dr. Sarah Jenkins',
  'Nurse John Doe',
  'Dr. Emily Chen',
  'James Wilson',
  'Maria Garcia',
  'Dr. Ali Hassan',
  'Nurse Fatima Omar',
  'Dr. Soran Ahmed',
  'Parwin Karim',
  'Dr. Sherzad Mahmoud',
];

// ─── Stat Card ───────────────────────────────────────────────────────────────

const StatCard = ({ title, value, icon, color, subtitle }: {
  title: string; value: string | number; icon: React.ReactNode;
  color: string; subtitle?: string;
}) => (
  <Paper sx={{ p: 3, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
      <Box>
        <Typography variant="subtitle2" color="text.secondary" gutterBottom>
          {title}
        </Typography>
        <Typography variant="h4" fontWeight="bold">
          {value}
        </Typography>
      </Box>
      <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: `${color}15`, color }}>
        {icon}
      </Box>
    </Box>
    {subtitle && (
      <Typography variant="caption" color="text.secondary">
        {subtitle}
      </Typography>
    )}
  </Paper>
);

// ─── Add License Modal ────────────────────────────────────────────────────────

interface AddLicenseModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: Omit<License, 'id' | 'role' | 'department' | 'status'>) => void;
  isRTL: boolean;
}

const BLANK_FORM = {
  employeeName: '',
  licenseType: '',
  licenseNumber: '',
  issueDate: '',
  expiryDate: '',
};

function AddLicenseModal({ open, onClose, onSave, isRTL }: AddLicenseModalProps) {
  const [form, setForm] = useState(BLANK_FORM);
  const [errors, setErrors] = useState<Partial<typeof BLANK_FORM>>({});

  const set = (key: keyof typeof BLANK_FORM) => (
    e: React.ChangeEvent<HTMLInputElement | { value: unknown }>
  ) => {
    setForm(prev => ({ ...prev, [key]: e.target.value as string }));
    if (errors[key]) setErrors(prev => ({ ...prev, [key]: '' }));
  };

  const validate = () => {
    const next: Partial<typeof BLANK_FORM> = {};
    if (!form.employeeName) next.employeeName = 'پێویستە';
    if (!form.licenseType) next.licenseType = 'پێویستە';
    if (!form.licenseNumber) next.licenseNumber = 'پێویستە';
    if (!form.issueDate) next.issueDate = 'پێویستە';
    if (!form.expiryDate) next.expiryDate = 'پێویستە';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = () => {
    if (!validate()) return;
    onSave(form);
    setForm(BLANK_FORM);
    setErrors({});
  };

  const handleClose = () => {
    setForm(BLANK_FORM);
    setErrors({});
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      maxWidth="sm"
      fullWidth
      dir={isRTL ? 'rtl' : 'ltr'}
      PaperProps={{ sx: { borderRadius: '12px' } }}
    >
      <DialogTitle sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        pb: 1,
        fontWeight: 700,
        fontSize: '1.05rem',
      }}>
        زیادکردنی مۆڵەتنامەی نوێ
        <IconButton size="small" onClick={handleClose} sx={{ color: 'text.secondary' }}>
          <X size={18} />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pt: 0.5 }}>

          {/* ناوی کارمەند */}
          <FormControl fullWidth size="small" error={!!errors.employeeName}>
            <InputLabel>ناوی کارمەند</InputLabel>
            <Select
              value={form.employeeName}
              label="ناوی کارمەند"
              onChange={e => setForm(prev => ({ ...prev, employeeName: e.target.value as string }))}
            >
              {EMPLOYEE_OPTIONS.map(name => (
                <MenuItem key={name} value={name}>{name}</MenuItem>
              ))}
            </Select>
            {errors.employeeName && (
              <Typography variant="caption" color="error" sx={{ mt: 0.5, mx: 1.75 }}>
                {errors.employeeName}
              </Typography>
            )}
          </FormControl>

          {/* جۆری مۆڵەتنامە */}
          <TextField
            fullWidth
            size="small"
            label="جۆری مۆڵەتنامە"
            placeholder="وەک: مۆڵەتی پزیشکی، بڕوانامەی نەشتەرگەری…"
            value={form.licenseType}
            onChange={set('licenseType')}
            error={!!errors.licenseType}
            helperText={errors.licenseType}
          />

          {/* ژمارەی مۆڵەتنامە */}
          <TextField
            fullWidth
            size="small"
            label="ژمارەی مۆڵەتنامە"
            placeholder="وەک: MD-12345678"
            value={form.licenseNumber}
            onChange={set('licenseNumber')}
            error={!!errors.licenseNumber}
            helperText={errors.licenseNumber}
            inputProps={{ style: { fontFamily: 'monospace' } }}
          />

          {/* بەرواری دەرچوون / بەرواری بەسەرچوون — side by side */}
          <Box sx={{ display: 'flex', gap: 2 }}>
            <TextField
              fullWidth
              size="small"
              type="date"
              label="بەرواری دەرچوون"
              InputLabelProps={{ shrink: true }}
              value={form.issueDate}
              onChange={set('issueDate')}
              error={!!errors.issueDate}
              helperText={errors.issueDate}
            />
            <TextField
              fullWidth
              size="small"
              type="date"
              label="بەرواری بەسەرچوون"
              InputLabelProps={{ shrink: true }}
              value={form.expiryDate}
              onChange={set('expiryDate')}
              error={!!errors.expiryDate}
              helperText={errors.expiryDate}
              inputProps={{ min: form.issueDate || undefined }}
            />
          </Box>

        </Box>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
        <Button variant="outlined" onClick={handleClose} color="inherit">
          پاشگەزبونەوە
        </Button>
        <Button variant="contained" onClick={handleSave} startIcon={<PlusCircle size={16} />}>
          پاشەکەوتکردن
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function Compliance() {
  const { t, isRTL } = useLanguage();
  const [licenses, setLicenses] = useState<License[]>(seedLicenses);
  const [searchTerm, setSearchTerm] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [addOpen, setAddOpen] = useState(false);

  const filteredLicenses = licenses.filter(license => {
    const matchesSearch =
      license.employeeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      license.licenseNumber.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesDepartment = departmentFilter === 'All' || license.department === departmentFilter;
    const matchesStatus = statusFilter === 'All' || license.status === statusFilter;
    return matchesSearch && matchesDepartment && matchesStatus;
  });

  const totalLicenses = licenses.length;
  const expiringSoon = licenses.filter(l => l.status === 'Expiring Soon').length;
  const expired = licenses.filter(l => l.status === 'Expired').length;
  const compliantCount = licenses.filter(l => l.status === 'Active').length;
  const complianceRate = totalLicenses > 0 ? Math.round((compliantCount / totalLicenses) * 100) : 0;

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Active': return 'success';
      case 'Expiring Soon': return 'warning';
      case 'Expired': return 'error';
      default: return 'default';
    }
  };

  const handleAddLicense = (data: Omit<License, 'id' | 'role' | 'department' | 'status'>) => {
    const today = new Date();
    const expiry = new Date(data.expiryDate);
    const daysUntilExpiry = Math.ceil((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    const status: License['status'] =
      daysUntilExpiry < 0 ? 'Expired' :
      daysUntilExpiry <= 30 ? 'Expiring Soon' :
      'Active';

    const newLicense: License = {
      id: String(Date.now()),
      role: '',
      department: '',
      status,
      ...data,
    };
    setLicenses(prev => [newLicense, ...prev]);
    setAddOpen(false);
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      {/* Header */}
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" fontWeight="bold" gutterBottom>
            {t('compliance')}
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Monitor staff certifications, licenses, and regulatory requirements.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<PlusCircle size={18} />}
          onClick={() => setAddOpen(true)}
        >
          {t('addLicense')}
        </Button>
      </Box>

      {/* Stats Grid */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard
            title={t('overallCompliance')}
            value={`${complianceRate}%`}
            icon={<Shield size={24} />}
            color="#10b981"
            subtitle={`${compliantCount} / ${totalLicenses} ${t('activeLabel')}`}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard
            title={t('expiringSoon')}
            value={expiringSoon}
            icon={<AlertCircle size={24} />}
            color="#f59e0b"
            subtitle={t('withinNext30Days')}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard
            title={t('expiredLabel')}
            value={expired}
            icon={<AlertTriangle size={24} />}
            color="#ef4444"
            subtitle={t('actionRequiredImmediately')}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard
            title={t('totalLicenses')}
            value={totalLicenses}
            icon={<FileText size={24} />}
            color="#3b82f6"
            subtitle={t('acrossAllDepartments')}
          />
        </Grid>
      </Grid>

      {/* Filters */}
      <Paper sx={{ p: 2, mb: 3 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField
              fullWidth
              placeholder={t('searchStaffOrLicense')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Search size={20} color="#94a3b8" />
                  </InputAdornment>
                ),
              }}
              size="small"
            />
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <FormControl fullWidth size="small">
              <InputLabel>{t('department')}</InputLabel>
              <Select
                value={departmentFilter}
                label={t('department')}
                onChange={(e) => setDepartmentFilter(e.target.value)}
              >
                <MenuItem value="All">{t('allDepartments')}</MenuItem>
                <MenuItem value="Cardiology">{t('cardiology')}</MenuItem>
                <MenuItem value="Emergency">{t('emergency')}</MenuItem>
                <MenuItem value="Pediatrics">{t('pediatrics')}</MenuItem>
                <MenuItem value="Radiology">Radiology</MenuItem>
                <MenuItem value="ICU">ICU</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <FormControl fullWidth size="small">
              <InputLabel>{t('status')}</InputLabel>
              <Select
                value={statusFilter}
                label={t('status')}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <MenuItem value="All">{t('allStatuses')}</MenuItem>
                <MenuItem value="Active">{t('activeLabel')}</MenuItem>
                <MenuItem value="Expiring Soon">{t('expiringSoon')}</MenuItem>
                <MenuItem value="Expired">{t('expiredLabel')}</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid size={{ xs: 12, md: 2 }} sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="outlined" startIcon={<Filter size={18} />}>
              {t('filters')}
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {/* Table */}
      <TableContainer component={Paper} sx={{ overflowX: 'auto' }}>
        <Table sx={{ minWidth: 800 }}>
          <TableHead>
            <TableRow>
              <TableCell>{t('employee')}</TableCell>
              <TableCell>{t('licenseType')}</TableCell>
              <TableCell>{t('licenseNumber')}</TableCell>
              <TableCell>{t('department')}</TableCell>
              <TableCell>{t('issueDate')}</TableCell>
              <TableCell>{t('expiryDate')}</TableCell>
              <TableCell>{t('status')}</TableCell>
              <TableCell>{t('actions')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredLicenses.map((license) => (
              <TableRow key={license.id} hover>
                <TableCell>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={600}>
                      {license.employeeName}
                    </Typography>
                    {license.role && (
                      <Typography variant="caption" color="text.secondary">
                        {license.role}
                      </Typography>
                    )}
                  </Box>
                </TableCell>
                <TableCell>{license.licenseType}</TableCell>
                <TableCell>
                  <Typography variant="body2" fontFamily="monospace">
                    {license.licenseNumber}
                  </Typography>
                </TableCell>
                <TableCell>
                  {license.department
                    ? <Chip label={license.department} size="small" variant="outlined" />
                    : <Typography variant="body2" color="text.disabled">—</Typography>
                  }
                </TableCell>
                <TableCell>{format(parseISO(license.issueDate), 'MMM d, yyyy')}</TableCell>
                <TableCell>
                  <Typography
                    variant="body2"
                    color={
                      license.status === 'Expired' ? 'error.main' :
                      license.status === 'Expiring Soon' ? 'warning.main' :
                      'text.primary'
                    }
                    fontWeight={license.status !== 'Active' ? 600 : 400}
                  >
                    {format(parseISO(license.expiryDate), 'MMM d, yyyy')}
                  </Typography>
                </TableCell>
                <TableCell>
                  <Chip
                    label={license.status}
                    color={getStatusColor(license.status) as any}
                    size="small"
                    icon={
                      license.status === 'Active' ? <CheckCircle size={14} /> :
                      license.status === 'Expired' ? <AlertTriangle size={14} /> :
                      <AlertCircle size={14} />
                    }
                  />
                </TableCell>
                <TableCell align="right">
                  <Tooltip title="Download">
                    <IconButton size="small">
                      <Download size={18} />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="More">
                    <IconButton size="small">
                      <MoreVertical size={18} />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
            {filteredLicenses.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ py: 8 }}>
                  <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, opacity: 0.5 }}>
                    <FileText size={48} />
                    <Typography variant="h6">{t('noResultsFound') || 'No licenses found'}</Typography>
                    <Typography variant="body2">Try adjusting your search or filters</Typography>
                  </Box>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Add License Modal */}
      <AddLicenseModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSave={handleAddLicense}
        isRTL={isRTL}
      />
    </Box>
  );
}
