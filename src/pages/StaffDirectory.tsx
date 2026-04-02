import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Grid, Card, CardContent, Avatar, Chip, Button,
  TextField, InputAdornment, Pagination, useMediaQuery, useTheme,
  CircularProgress, Alert, Snackbar, Dialog, DialogTitle, DialogContent,
  DialogActions, IconButton, Tooltip, Tabs, Tab, Badge, Divider
} from '@mui/material';
import { DataGrid, GridColDef, GridToolbar } from '@mui/x-data-grid';
import {
  Search, Plus, LayoutGrid, List as ListIcon, Stethoscope, Clock,
  Archive, RotateCcw, AlertTriangle, Users, UserX
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { employeesApi } from '../services/api';
import { UserRole } from '../types';

// ── Tab panel helper ─────────────────────────────────────────────
function TabPanel({ children, value, index }: { children: React.ReactNode; value: number; index: number }) {
  return value === index ? <Box>{children}</Box> : null;
}

// ── Status chip helper ───────────────────────────────────────────
function StatusChip({ rawStatus, label }: { rawStatus: string; label: string }) {
  const colorMap: Record<string, { bg: string; color: string }> = {
    ACTIVE:    { bg: '#dcfce7', color: '#16a34a' },
    ON_LEAVE:  { bg: '#fef3c7', color: '#d97706' },
    SUSPENDED: { bg: '#fee2e2', color: '#dc2626' },
    PART_TIME: { bg: '#ede9fe', color: '#7c3aed' },
  };
  const style = colorMap[rawStatus] || { bg: '#f1f5f9', color: '#64748b' };
  return (
    <Chip
      label={label}
      size="small"
      sx={{ fontWeight: 700, fontSize: 10, textTransform: 'uppercase', bgcolor: style.bg, color: style.color }}
    />
  );
}

export default function StaffDirectory() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { user } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [activeTab, setActiveTab] = useState(0);          // 0 = Active, 1 = Archived
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [staffRows, setStaffRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [archiveTarget, setArchiveTarget] = useState<any | null>(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false, message: '', severity: 'success',
  });
  const pageSize = 6;

  const canManageArchive =
    user?.role === UserRole.SUPER_ADMIN || user?.role === UserRole.HR_MANAGER;

  // ── Data fetching ─────────────────────────────────────────────
  const loadEmployees = async (searchTerm?: string, archived = false) => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = {};
      if (searchTerm) params.search = searchTerm;
      if (archived)   params.archived = 'true';
      const data = await employeesApi.getAll(params);
      setStaffRows(
        data.map((e: any) => ({
          id:         e.id,
          dbId:       e.id,
          name:       `${e.firstName} ${e.lastName}`,
          role:       e.jobTitle,
          dept:       e.department?.name || '—',
          exp:        `${e.experience} Yrs`,
          status:     e.status
            .replace('_', ' ')
            .replace('ACTIVE', 'Active')
            .replace('ON LEAVE', 'On Leave')
            .replace('SUSPENDED', 'Suspended')
            .replace('PART TIME', 'Part-Time'),
          rawStatus:  e.status,
          avatar:     e.avatar || `https://picsum.photos/seed/${e.firstName.toLowerCase()}/100/100`,
          employeeId: e.employeeId,
          email:      e.email,
          isActive:   e.isActive,
        }))
      );
    } catch (err: any) {
      setError(err.message || 'Failed to load staff');
    } finally {
      setLoading(false);
    }
  };

  // Reload whenever tab changes
  useEffect(() => {
    setPage(1);
    setSearch('');
    loadEmployees(undefined, activeTab === 1);
  }, [activeTab]);

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setPage(1);
    const timer = setTimeout(() => loadEmployees(e.target.value, activeTab === 1), 400);
    return () => clearTimeout(timer);
  };

  // ── Archive active employee ───────────────────────────────────
  const handleArchive = async () => {
    if (!archiveTarget) return;
    setArchiveLoading(true);
    try {
      await employeesApi.archive(archiveTarget.dbId);
      setSnackbar({ open: true, message: `${archiveTarget.name} has been archived.`, severity: 'success' });
      setArchiveTarget(null);
      loadEmployees(search || undefined, false);
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'Failed to archive employee.', severity: 'error' });
    } finally {
      setArchiveLoading(false);
    }
  };

  // ── Reactivate archived employee ──────────────────────────────
  const handleReactivate = async (person: any) => {
    try {
      await employeesApi.restore(person.dbId);
      setSnackbar({ open: true, message: `${person.name} has been reactivated.`, severity: 'success' });
      loadEmployees(search || undefined, true);
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'Failed to reactivate employee.', severity: 'error' });
    }
  };

  const paginatedRows = staffRows.slice((page - 1) * pageSize, page * pageSize);
  const isArchivedTab = activeTab === 1;

  // ── DataGrid columns ──────────────────────────────────────────
  const columns: GridColDef[] = [
    {
      field: 'name', headerName: t('name'), flex: 1.5,
      renderCell: (params) => (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Avatar src={params.row.avatar} sx={{ width: 32, height: 32 }} />
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{params.value}</Typography>
            <Typography variant="caption" color="text.secondary">{params.row.employeeId}</Typography>
          </Box>
        </Box>
      ),
    },
    { field: 'role', headerName: t('role'), flex: 1 },
    { field: 'dept', headerName: t('department'), flex: 1 },
    { field: 'exp',  headerName: t('experience'), width: 110 },
    {
      field: 'status', headerName: t('statusCol'), width: 130,
      renderCell: (params) => <StatusChip rawStatus={params.row.rawStatus} label={params.value} />,
    },
    {
      field: 'actions', headerName: t('actionsCol'), width: 200, sortable: false,
      renderCell: (params) => (
        <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
          {/* View profile — always visible */}
          <Button size="small" variant="text" sx={{ fontWeight: 700, px: 1, minWidth: 0 }}
            onClick={() => navigate('/profile', { state: { staffMember: params.row } })}>
            {t('view')}
          </Button>

          {/* Active tab: archive button */}
          {canManageArchive && !isArchivedTab && (
            <Tooltip title={t('deactivateEmployee')}>
              <IconButton size="small" color="error" onClick={() => setArchiveTarget(params.row)}>
                <Archive size={15} />
              </IconButton>
            </Tooltip>
          )}

          {/* Archived tab: reactivate button only */}
          {canManageArchive && isArchivedTab && (
            <Tooltip title={t('reactivateEmployee')}>
              <Button
                size="small" variant="outlined" color="success"
                startIcon={<RotateCcw size={13} />}
                sx={{ fontWeight: 700, px: 1, fontSize: 11 }}
                onClick={() => handleReactivate(params.row)}
              >
                {t('reactivateEmployee')}
              </Button>
            </Tooltip>
          )}
        </Box>
      ),
    },
  ];

  // ── Employee card (grid view) ─────────────────────────────────
  const EmployeeCard = ({ person, index }: { person: any; index: number }) => (
    <motion.div
      key={person.id}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.25, delay: index * 0.04 }}
    >
      <Card sx={{
        textAlign: 'center', position: 'relative', height: '100%',
        opacity: isArchivedTab ? 0.82 : 1,
        transition: 'all 0.25s',
        '&:hover': { boxShadow: '0 12px 24px -6px rgba(0,0,0,0.12)', transform: 'translateY(-4px)' },
      }}>
        {/* Archived banner */}
        {isArchivedTab && (
          <Box sx={{
            position: 'absolute', top: 0, left: 0, right: 0,
            bgcolor: 'error.main', py: 0.5, borderRadius: '20px 20px 0 0',
          }}>
            <Typography variant="caption" sx={{ color: 'white', fontWeight: 800, letterSpacing: '0.1em', fontSize: '0.6rem' }}>
              ● {t('archived')}
            </Typography>
          </Box>
        )}

        {/* Status chip */}
        <Box sx={{ position: 'absolute', top: isArchivedTab ? 36 : 16, right: 16 }}>
          <StatusChip rawStatus={person.rawStatus} label={person.status} />
        </Box>

        <CardContent sx={{ p: 3.5, pt: isArchivedTab ? 6 : 3.5 }}>
          <Avatar
            src={person.avatar}
            sx={{
              width: 88, height: 88, mx: 'auto', mb: 2,
              border: '3px solid',
              borderColor: isArchivedTab ? 'error.light' : 'primary.light',
            }}
          />
          <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>{person.name}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5, mt: 0.5 }}>{person.role}</Typography>

          <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, mb: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'text.secondary' }}>
              <Stethoscope size={13} />
              <Typography variant="caption" fontWeight={600}>{person.dept}</Typography>
            </Box>
            <Box sx={{ width: 3, height: 3, bgcolor: 'grey.300', borderRadius: '50%', alignSelf: 'center' }} />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'text.secondary' }}>
              <Clock size={13} />
              <Typography variant="caption" fontWeight={600}>{person.exp}</Typography>
            </Box>
          </Box>

          {/* Action buttons */}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {/* Profile is always accessible */}
            <Button fullWidth variant="outlined" size="small" sx={{ fontWeight: 700 }}
              onClick={() => navigate('/profile', { state: { staffMember: person } })}>
              {t('viewProfile')}
            </Button>

            {/* Active tab → archive */}
            {canManageArchive && !isArchivedTab && (
              <Button
                fullWidth variant="outlined" color="error" size="small"
                startIcon={<Archive size={13} />}
                sx={{ fontWeight: 700 }}
                onClick={() => setArchiveTarget(person)}
              >
                {t('deactivateEmployee')}
              </Button>
            )}

            {/* Archived tab → reactivate only */}
            {canManageArchive && isArchivedTab && (
              <Button
                fullWidth variant="contained" color="success" size="small"
                startIcon={<RotateCcw size={13} />}
                sx={{ fontWeight: 700 }}
                onClick={() => handleReactivate(person)}
              >
                {t('reactivateEmployee')}
              </Button>
            )}
          </Box>
        </CardContent>
      </Card>
    </motion.div>
  );

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      {/* ── Snackbar ──────────────────────────────────────────── */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4500}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          severity={snackbar.severity}
          onClose={() => setSnackbar(s => ({ ...s, open: false }))}
          sx={{ fontWeight: 600, borderRadius: 3 }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>

      {/* ── Page header ───────────────────────────────────────── */}
      <Box sx={{
        mb: 3,
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        justifyContent: 'space-between',
        alignItems: { xs: 'flex-start', sm: 'center' },
        gap: 2,
      }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, mb: 0.5 }}>{t('staffDirectory')}</Typography>
          <Typography variant="body1" color="text.secondary">{t('manageStaffAccess')}</Typography>
        </Box>
        {!isArchivedTab && (
          <Button
            variant="contained"
            startIcon={<Plus size={18} />}
            sx={{ px: 3, py: 1.2, fontWeight: 700 }}
            onClick={() => navigate('/staff/add')}
          >
            {t('addNewEmployee')}
          </Button>
        )}
      </Box>

      {/* ── Tabs ──────────────────────────────────────────────── */}
      <Card sx={{ mb: 3, borderRadius: 3, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
        <Box sx={{ px: 2, pt: 1.5, pb: 0, bgcolor: 'background.paper' }}>
          <Tabs
            value={activeTab}
            onChange={(_, v) => setActiveTab(v)}
            sx={{
              '& .MuiTabs-indicator': {
                height: 3,
                borderRadius: '3px 3px 0 0',
              },
              '& .MuiTab-root': {
                fontWeight: 700,
                fontSize: '0.875rem',
                textTransform: 'none',
                minHeight: 52,
                px: 3,
                gap: 1,
              },
            }}
          >
            <Tab
              icon={<Users size={17} />}
              iconPosition="start"
              label={
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  {t('activeEmployees')}
                  {!loading && activeTab === 0 && (
                    <Chip
                      label={staffRows.length}
                      size="small"
                      sx={{ height: 20, fontWeight: 800, fontSize: 11,
                        bgcolor: 'primary.main', color: 'white',
                        '& .MuiChip-label': { px: 1 } }}
                    />
                  )}
                </Box>
              }
            />
            <Tab
              icon={<UserX size={17} />}
              iconPosition="start"
              label={
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  {t('archivedEmployees')}
                  {!loading && activeTab === 1 && (
                    <Chip
                      label={staffRows.length}
                      size="small"
                      sx={{ height: 20, fontWeight: 800, fontSize: 11,
                        bgcolor: 'error.main', color: 'white',
                        '& .MuiChip-label': { px: 1 } }}
                    />
                  )}
                </Box>
              }
            />
          </Tabs>
        </Box>
        <Divider />

        {/* Search + view toggle inside card */}
        <Box sx={{ px: 2.5, py: 2, display: 'flex', gap: 2, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <TextField
            size="small"
            placeholder={`${t('search')} ${isArchivedTab ? t('archivedEmployees') : t('activeEmployees')}…`}
            value={search}
            onChange={handleSearch}
            InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }}
            sx={{ width: { xs: '100%', sm: 300 } }}
          />
          <Box sx={{ display: { xs: 'none', sm: 'flex' }, gap: 0.5 }}>
            {(['grid', 'list'] as const).map(m => (
              <Button
                key={m}
                size="small"
                variant={viewMode === m ? 'contained' : 'text'}
                onClick={() => setViewMode(m)}
                sx={{ minWidth: 40, color: viewMode === m ? 'white' : 'text.secondary', px: 1.5 }}
              >
                {m === 'grid' ? <LayoutGrid size={18} /> : <ListIcon size={18} />}
              </Button>
            ))}
          </Box>
        </Box>
      </Card>

      {/* ── Error ─────────────────────────────────────────────── */}
      {error && <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>{error}</Alert>}

      {/* ── Content ───────────────────────────────────────────── */}
      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
          <CircularProgress />
        </Box>
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            {/* ── List (DataGrid) view ─────────────────────── */}
            {viewMode === 'list' && !isMobile && (
              <Card sx={{ height: 520, width: '100%', borderRadius: 3, border: '1px solid', borderColor: 'divider' }}>
                <DataGrid
                  rows={staffRows}
                  columns={columns}
                  slots={{ toolbar: GridToolbar }}
                  slotProps={{ toolbar: { showQuickFilter: true } }}
                  initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
                  pageSizeOptions={[5, 10, 25]}
                  disableRowSelectionOnClick
                  sx={{ border: 'none', '& .MuiDataGrid-columnHeaders': { bgcolor: 'action.hover' } }}
                />
              </Card>
            )}

            {/* ── Grid (card) view ─────────────────────────── */}
            {(viewMode === 'grid' || isMobile) && (
              <>
                {staffRows.length === 0 ? (
                  <Box sx={{
                    textAlign: 'center', py: 12,
                    border: '2px dashed', borderColor: 'divider',
                    borderRadius: 4,
                  }}>
                    {isArchivedTab
                      ? <UserX size={52} color="#cbd5e1" />
                      : <Users size={52} color="#cbd5e1" />}
                    <Typography variant="h6" color="text.secondary" sx={{ mt: 2, fontWeight: 700 }}>
                      {isArchivedTab ? 'No archived employees found' : 'No active employees found'}
                    </Typography>
                    <Typography variant="body2" color="text.disabled" sx={{ mt: 0.5 }}>
                      {isArchivedTab
                        ? 'When employees are deactivated, they appear here.'
                        : 'Add your first employee to get started.'}
                    </Typography>
                  </Box>
                ) : (
                  <>
                    <Grid container spacing={3}>
                      {paginatedRows.map((person, index) => (
                        <Grid size={{ xs: 12, sm: 6, lg: 4 }} key={person.id}>
                          <EmployeeCard person={person} index={index} />
                        </Grid>
                      ))}
                    </Grid>

                    <Box sx={{ mt: 5, display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
                      <Typography variant="body2" color="text.secondary">
                        {t('showing')}{' '}
                        <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>
                          {Math.min((page - 1) * pageSize + 1, staffRows.length)}
                        </Box>
                        {' '}{t('to')}{' '}
                        <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>
                          {Math.min(page * pageSize, staffRows.length)}
                        </Box>
                        {' '}{t('of')}{' '}
                        <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>
                          {staffRows.length}
                        </Box>
                        {' '}{t('results')}
                      </Typography>
                      <Pagination
                        count={Math.ceil(staffRows.length / pageSize)}
                        page={page}
                        onChange={(_, v) => setPage(v)}
                        color="primary"
                        shape="rounded"
                        size="small"
                        siblingCount={0}
                      />
                    </Box>
                  </>
                )}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      )}

      {/* ── Archive Confirmation Dialog ────────────────────────── */}
      <Dialog
        open={Boolean(archiveTarget)}
        onClose={() => !archiveLoading && setArchiveTarget(null)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 4 } }}
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, fontWeight: 700, pb: 1 }}>
          <Box sx={{ p: 1, bgcolor: 'error.light', borderRadius: 2, color: 'error.main', display: 'flex' }}>
            <AlertTriangle size={20} />
          </Box>
          {t('archiveConfirmTitle')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body1" sx={{ mb: 2 }}>
            You are about to archive{' '}
            <Box component="span" sx={{ fontWeight: 800 }}>{archiveTarget?.name}</Box>.
          </Typography>
          <Alert severity="warning" sx={{ borderRadius: 2 }}>
            {t('archiveConfirmText')}
          </Alert>
        </DialogContent>
        <DialogActions sx={{ p: 2.5, gap: 1 }}>
          <Button
            onClick={() => setArchiveTarget(null)}
            variant="outlined"
            disabled={archiveLoading}
            sx={{ flex: 1 }}
          >
            Cancel
          </Button>
          <Button
            onClick={handleArchive}
            variant="contained"
            color="error"
            disabled={archiveLoading}
            startIcon={archiveLoading ? <CircularProgress size={16} color="inherit" /> : <Archive size={16} />}
            sx={{ flex: 1, fontWeight: 700 }}
          >
            {t('confirmArchive')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
