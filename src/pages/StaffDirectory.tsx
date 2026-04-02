import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Grid, Card, CardContent, Avatar, Chip, Button,
  TextField, InputAdornment, Pagination, useMediaQuery, useTheme,
  CircularProgress, Alert, Snackbar, Dialog, DialogTitle, DialogContent,
  DialogActions, IconButton, Tooltip
} from '@mui/material';
import { DataGrid, GridColDef, GridToolbar } from '@mui/x-data-grid';
import { Search, Plus, LayoutGrid, List as ListIcon, Stethoscope, Clock, Archive, RotateCcw, AlertTriangle } from 'lucide-react';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { employeesApi } from '../services/api';
import { UserRole } from '../types';

export default function StaffDirectory() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { user } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [staffRows, setStaffRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showArchived, setShowArchived] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<any | null>(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({ open: false, message: '', severity: 'success' });
  const pageSize = 6;

  const canManageArchive = user?.role === UserRole.SUPER_ADMIN || user?.role === UserRole.HR_MANAGER;

  const loadEmployees = async (searchTerm?: string, archived = false) => {
    try {
      setLoading(true);
      const params: any = {};
      if (searchTerm) params.search = searchTerm;
      if (archived) params.archived = 'true';
      const data = await employeesApi.getAll(params);
      setStaffRows(data.map((e: any) => ({
        id: e.id,
        dbId: e.id,
        name: `${e.firstName} ${e.lastName}`,
        role: e.jobTitle,
        dept: e.department?.name || '—',
        exp: `${e.experience} Yrs`,
        status: e.status.replace('_', ' ').replace('ACTIVE', 'Active').replace('ON LEAVE', 'On Leave').replace('SUSPENDED', 'Suspended').replace('PART TIME', 'Part-Time'),
        avatar: e.avatar || `https://picsum.photos/seed/${e.firstName.toLowerCase()}/100/100`,
        employeeId: e.employeeId,
        email: e.email,
        rawStatus: e.status,
        isActive: e.isActive,
      })));
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load staff');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEmployees(search || undefined, showArchived);
  }, [showArchived]);

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setPage(1);
    const timer = setTimeout(() => loadEmployees(e.target.value, showArchived), 400);
    return () => clearTimeout(timer);
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    setArchiveLoading(true);
    try {
      await employeesApi.archive(archiveTarget.dbId);
      setSnackbar({ open: true, message: `${archiveTarget.name} has been archived.`, severity: 'success' });
      setArchiveTarget(null);
      loadEmployees(search || undefined, showArchived);
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'Failed to archive employee.', severity: 'error' });
    } finally {
      setArchiveLoading(false);
    }
  };

  const handleRestore = async (person: any) => {
    try {
      await employeesApi.restore(person.dbId);
      setSnackbar({ open: true, message: `${person.name} has been restored.`, severity: 'success' });
      loadEmployees(search || undefined, showArchived);
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'Failed to restore employee.', severity: 'error' });
    }
  };

  const paginatedRows = staffRows.slice((page - 1) * pageSize, page * pageSize);

  const columns: GridColDef[] = [
    {
      field: 'name', headerName: t('name'), flex: 1,
      renderCell: (params) => (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Avatar src={params.row.avatar} sx={{ width: 32, height: 32 }} />
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{params.value}</Typography>
            <Typography variant="caption" color="text.secondary">{params.row.employeeId}</Typography>
          </Box>
        </Box>
      )
    },
    { field: 'role', headerName: t('role'), flex: 1 },
    { field: 'dept', headerName: t('department'), flex: 1 },
    { field: 'exp', headerName: t('experience'), width: 120 },
    {
      field: 'status', headerName: t('statusCol'), width: 130,
      renderCell: (params) => (
        <Chip
          label={params.value}
          size="small"
          sx={{
            fontWeight: 700, fontSize: 10,
            bgcolor: params.row.rawStatus === 'ACTIVE' ? 'success.light' : params.row.rawStatus === 'ON_LEAVE' ? 'warning.light' : 'error.light',
            color: params.row.rawStatus === 'ACTIVE' ? 'success.main' : params.row.rawStatus === 'ON_LEAVE' ? 'warning.main' : 'error.main',
          }}
        />
      )
    },
    {
      field: 'actions', headerName: t('actionsCol'), width: 140, sortable: false,
      renderCell: (params) => (
        <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
          <Button size="small" variant="text" sx={{ fontWeight: 700, minWidth: 0, px: 1 }}
            onClick={() => navigate('/profile', { state: { staffMember: params.row } })}>
            {t('view')}
          </Button>
          {canManageArchive && !showArchived && (
            <Tooltip title={t('deactivateEmployee')}>
              <IconButton size="small" color="error" onClick={() => setArchiveTarget(params.row)}>
                <Archive size={15} />
              </IconButton>
            </Tooltip>
          )}
          {canManageArchive && showArchived && (
            <Tooltip title={t('restoreEmployee')}>
              <IconButton size="small" color="success" onClick={() => handleRestore(params.row)}>
                <RotateCcw size={15} />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      )
    }
  ];

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      <Snackbar open={snackbar.open} autoHideDuration={4000} onClose={() => setSnackbar(s => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} onClose={() => setSnackbar(s => ({ ...s, open: false }))}>{snackbar.message}</Alert>
      </Snackbar>

      {/* ── Header ─────────────────────────────────────────── */}
      <Box sx={{ mb: 4, display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'flex-start', sm: 'flex-end' }, gap: 2 }}>
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
            <Typography variant="h4" sx={{ fontWeight: 700 }}>{t('staffDirectory')}</Typography>
            {showArchived && (
              <Chip label={t('archived')} size="small" sx={{ fontWeight: 700, bgcolor: 'error.light', color: 'error.main' }} />
            )}
          </Box>
          <Typography variant="body1" color="text.secondary">{t('manageStaffAccess')}</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
          {canManageArchive && (
            <Button
              variant="outlined"
              size="small"
              startIcon={showArchived ? <RotateCcw size={16} /> : <Archive size={16} />}
              onClick={() => { setShowArchived(v => !v); setPage(1); }}
              sx={{ fontWeight: 700 }}
            >
              {showArchived ? t('viewActiveStaff') : t('viewArchivedStaff')}
            </Button>
          )}
          {!showArchived && (
            <Button variant="contained" startIcon={<Plus size={18} />}
              sx={{ px: 3, py: 1.2 }}
              onClick={() => navigate('/staff/add')}>
              {t('addNewEmployee')}
            </Button>
          )}
        </Box>
      </Box>

      {/* ── Search & View Toggle ─────────────────────────── */}
      <Box sx={{ mb: 3, display: 'flex', gap: 2, flexDirection: { xs: 'column', sm: 'row' }, alignItems: 'center', justifyContent: 'space-between' }}>
        <TextField
          size="small" placeholder={`${t('search')}...`} value={search} onChange={handleSearch}
          InputProps={{ startAdornment: <InputAdornment position="start"><Search size={18} /></InputAdornment> }}
          sx={{ width: { xs: '100%', sm: 300 } }}
        />
        <Box sx={{ display: { xs: 'none', sm: 'flex' }, gap: 1 }}>
          <Button size="small" variant={viewMode === 'grid' ? 'contained' : 'text'}
            onClick={() => setViewMode('grid')} sx={{ color: viewMode === 'grid' ? 'white' : 'text.secondary' }}>
            <LayoutGrid size={20} />
          </Button>
          <Button size="small" variant={viewMode === 'list' ? 'contained' : 'text'}
            onClick={() => setViewMode('list')} sx={{ color: viewMode === 'list' ? 'white' : 'text.secondary' }}>
            <ListIcon size={20} />
          </Button>
        </Box>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress />
        </Box>
      ) : (
        <>
          {viewMode === 'list' && !isMobile && (
            <Card sx={{ height: 500, width: '100%', mb: 3 }}>
              <DataGrid
                rows={staffRows} columns={columns}
                slots={{ toolbar: GridToolbar }}
                slotProps={{ toolbar: { showQuickFilter: true } }}
                initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
                pageSizeOptions={[5, 10, 25]}
                disableRowSelectionOnClick
                sx={{ border: 'none' }}
              />
            </Card>
          )}

          {(viewMode === 'grid' || isMobile) && (
            <>
              <Grid container spacing={3}>
                {paginatedRows.map((person, index) => (
                  <Grid size={{ xs: 12, sm: 6, lg: 4 }} key={person.id}>
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.3, delay: index * 0.05 }}
                    >
                      <Card sx={{
                        textAlign: 'center', position: 'relative',
                        opacity: !person.isActive ? 0.75 : 1,
                        '&:hover': { boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)', transform: 'translateY(-4px)', transition: '0.3s' }
                      }}>
                        {/* Archive badge */}
                        {!person.isActive && (
                          <Box sx={{
                            position: 'absolute', top: 0, left: 0, right: 0,
                            bgcolor: 'error.main', py: 0.5,
                            borderRadius: '20px 20px 0 0',
                          }}>
                            <Typography variant="caption" sx={{ color: 'white', fontWeight: 800, letterSpacing: '0.1em', fontSize: '0.65rem' }}>
                              {t('archived')}
                            </Typography>
                          </Box>
                        )}
                        <Box sx={{ position: 'absolute', top: !person.isActive ? 36 : 16, right: 16 }}>
                          <Chip
                            label={person.status}
                            size="small"
                            sx={{
                              fontWeight: 700, fontSize: 10, textTransform: 'uppercase',
                              bgcolor: person.rawStatus === 'ACTIVE' ? 'success.light' : person.rawStatus === 'ON_LEAVE' ? 'warning.light' : person.rawStatus === 'SUSPENDED' ? 'error.light' : 'grey.100',
                              color: person.rawStatus === 'ACTIVE' ? 'success.main' : person.rawStatus === 'ON_LEAVE' ? 'warning.main' : person.rawStatus === 'SUSPENDED' ? 'error.main' : 'text.secondary',
                            }}
                          />
                        </Box>
                        <CardContent sx={{ p: 4, pt: !person.isActive ? 6 : 4 }}>
                          <Avatar src={person.avatar} sx={{ width: 96, height: 96, mx: 'auto', mb: 2, border: '4px solid', borderColor: 'background.paper' }} />
                          <Typography variant="h6" sx={{ fontWeight: 700 }}>{person.name}</Typography>
                          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>{person.role}</Typography>
                          <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, mb: 3 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'text.secondary' }}>
                              <Stethoscope size={14} />
                              <Typography variant="caption" sx={{ fontWeight: 600 }}>{person.dept}</Typography>
                            </Box>
                            <Box sx={{ width: 4, height: 4, bgcolor: 'grey.300', borderRadius: '50%', alignSelf: 'center' }} />
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'text.secondary' }}>
                              <Clock size={14} />
                              <Typography variant="caption" sx={{ fontWeight: 600 }}>{person.exp} Exp</Typography>
                            </Box>
                          </Box>

                          {/* Action buttons */}
                          <Box sx={{ display: 'flex', gap: 1, flexDirection: 'column' }}>
                            <Button fullWidth variant="outlined" sx={{ fontWeight: 700 }}
                              onClick={() => navigate('/profile', { state: { staffMember: person } })}>
                              {t('viewProfile')}
                            </Button>
                            {canManageArchive && !showArchived && (
                              <Button
                                fullWidth variant="outlined" color="error" size="small"
                                startIcon={<Archive size={14} />}
                                sx={{ fontWeight: 700 }}
                                onClick={() => setArchiveTarget(person)}
                              >
                                {t('deactivateEmployee')}
                              </Button>
                            )}
                            {canManageArchive && showArchived && (
                              <Button
                                fullWidth variant="outlined" color="success" size="small"
                                startIcon={<RotateCcw size={14} />}
                                sx={{ fontWeight: 700 }}
                                onClick={() => handleRestore(person)}
                              >
                                {t('restoreEmployee')}
                              </Button>
                            )}
                          </Box>
                        </CardContent>
                      </Card>
                    </motion.div>
                  </Grid>
                ))}
              </Grid>

              {staffRows.length === 0 && !loading && (
                <Box sx={{ textAlign: 'center', py: 10 }}>
                  <Archive size={48} color="#cbd5e1" />
                  <Typography variant="h6" color="text.secondary" sx={{ mt: 2, fontWeight: 600 }}>
                    {showArchived ? 'No archived employees' : 'No active employees'}
                  </Typography>
                </Box>
              )}

              <Box sx={{ mt: 6, display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
                <Typography variant="body2" color="text.secondary">
                  {t('showing')} <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{Math.min((page - 1) * pageSize + 1, staffRows.length)}</Box> {t('to')} <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{Math.min(page * pageSize, staffRows.length)}</Box> {t('of')} <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{staffRows.length}</Box> {t('results')}
                </Typography>
                <Pagination count={Math.ceil(staffRows.length / pageSize)} page={page} onChange={(_, v) => setPage(v)} color="primary" shape="rounded" size="small" siblingCount={0} />
              </Box>
            </>
          )}
        </>
      )}

      {/* ── Archive Confirmation Modal ─────────────────────── */}
      <Dialog open={Boolean(archiveTarget)} onClose={() => setArchiveTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, fontWeight: 700 }}>
          <Box sx={{ p: 1, bgcolor: 'error.light', borderRadius: 2, color: 'error.main', display: 'flex' }}>
            <AlertTriangle size={20} />
          </Box>
          {t('archiveConfirmTitle')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body1" sx={{ mb: 2 }}>
            You are about to archive <strong>{archiveTarget?.name}</strong>.
          </Typography>
          <Alert severity="warning" sx={{ borderRadius: 2 }}>
            {t('archiveConfirmText')}
          </Alert>
        </DialogContent>
        <DialogActions sx={{ p: 2.5, gap: 1 }}>
          <Button onClick={() => setArchiveTarget(null)} variant="outlined" sx={{ flex: 1 }}>Cancel</Button>
          <Button
            onClick={handleArchive}
            variant="contained" color="error"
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
