import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, Card, CardContent, Grid, TextField, Button,
  Avatar, Divider, IconButton, Chip, Tooltip, Dialog, DialogTitle,
  DialogContent, DialogActions, Snackbar, Alert, CircularProgress, Skeleton,
  Checkbox, FormControlLabel
} from '@mui/material';
import { Camera, Save, Phone, User as UserIcon, Star, MapPin, ShieldCheck, Eye, Download, Upload, X, Trash2, FileText, Fingerprint } from 'lucide-react';
import BiometricEnrollModal from '../../components/BiometricEnrollModal';
import { motion } from 'motion/react';
import { useLocation } from 'react-router-dom';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { UserRole } from '../../types';
import { employeesApi, documentsApi } from '../../services/api';

/* ── Derive status label + chip colour from expiryDate ── */
function getDocStatus(expiryDate: string | null | undefined): { key: 'validStatus' | 'expiringSoon' | 'expiredStatus'; color: 'success' | 'warning' | 'error' } {
  if (!expiryDate) return { key: 'validStatus', color: 'success' };
  const diff = Math.ceil((new Date(expiryDate).getTime() - Date.now()) / 86_400_000);
  if (diff < 0)  return { key: 'expiredStatus',  color: 'error'   };
  if (diff <= 60) return { key: 'expiringSoon',   color: 'warning' };
  return { key: 'validStatus', color: 'success' };
}

export default function StaffProfile() {
  const { t } = useLanguage();
  const { user: loggedInUser, updateSession } = useAuth();
  const location = useLocation();
  const fileInputRef     = useRef<HTMLInputElement>(null);
  const updateFileRef    = useRef<HTMLInputElement>(null);
  const profileImgRef    = useRef<HTMLInputElement>(null);
  const [updatingDocId,    setUpdatingDocId]    = useState<string | null>(null);
  const [avatarUploading,  setAvatarUploading]  = useState(false);

  /* ── Who are we viewing? ── */
  const state = location.state as { staffMember?: any } | null;
  const isViewingOther = !!state?.staffMember;
  const targetUser = state?.staffMember || loggedInUser;

  /* ── Permissions based on the LOGGED-IN user's role (never the viewed user's) ── */
  const canEditCore = loggedInUser?.role === UserRole.SUPER_ADMIN || loggedInUser?.role === UserRole.HR_MANAGER;
  const canManageDocs = canEditCore; // same privilege set

  /* ── UI state ── */
  const [loading,      setLoading]      = useState(true);
  const [saving,       setSaving]       = useState(false);
  const [uploading,    setUploading]    = useState(false);
  const [empData,      setEmpData]      = useState<any>(null);
  const [documents,    setDocuments]    = useState<any[]>([]);
  const [previewOpen,  setPreviewOpen]  = useState(false);
  const [selectedDoc,  setSelectedDoc]  = useState<any>(null);
  const [pdfFailed,    setPdfFailed]    = useState(false);
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [snackbar,     setSnackbar]     = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' | 'info' });

  const isMobile = useMemo(() => typeof window !== 'undefined' && window.innerWidth < 768, []);

  const isPdfDoc = (doc: any) => {
    if (!doc) return false;
    const url  = (doc.fileUrl  || '').toLowerCase();
    const name = (doc.fileName || '').toLowerCase();
    return url.startsWith('data:application/pdf') ||
           url.startsWith('data:application/octet-stream') && name.endsWith('.pdf') ||
           name.endsWith('.pdf');
  };

  const pdfBlobUrl = useMemo(() => {
    if (!selectedDoc || !isPdfDoc(selectedDoc)) return null;
    const src = selectedDoc.fileUrl as string;
    if (!src?.startsWith('data:')) return src || null;
    try {
      const [, b64] = src.split(',');
      const binary  = atob(b64);
      const bytes   = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    } catch { return null; }
  }, [selectedDoc]);

  useEffect(() => {
    setPdfFailed(false);
    return () => { if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl); };
  }, [pdfBlobUrl]);

  /* ── Form state ── */
  const [form, setForm] = useState({
    firstName: '', lastName: '', email: '', phone: '', address: '',
    biometricEnrollId: '',
    contactName: '', relationship: '', emergencyPhone: '',
    isAttendanceExempt: false,
    canDriveFleet: false,
    permissionGroupId: '',
    experience: '0',
  });

  /* ── Load real data ── */
  const loadData = useCallback(async () => {
    const userId = targetUser?.id;
    if (!userId) { setLoading(false); return; }
    setLoading(true);
    try {
      const [emp, docs] = await Promise.all([
        employeesApi.getById(userId),
        documentsApi.getByEmployee(userId),
      ]);
      setEmpData(emp);
      setForm({
        firstName:      emp.firstName   ?? '',
        lastName:       emp.lastName    ?? '',
        email:          emp.email       ?? '',
        phone:          emp.phone       ?? '',
        address:        emp.address     ?? '',
        biometricEnrollId: emp.biometricEnrollId ?? '',
        contactName:    '',
        relationship:   '',
        emergencyPhone: '',
        experience: emp.experience?.toString() || '0',
        permissionGroupId: emp.permissionGroup?.id || '',
        isAttendanceExempt: emp.isAttendanceExempt ?? false,
        canDriveFleet: emp.canDriveFleet ?? false,
      });
      setDocuments(Array.isArray(docs) ? docs : []);
    } catch {
      setSnackbar({ open: true, message: 'Failed to load profile data.', severity: 'error' });
    } finally {
      setLoading(false);
    }
  }, [targetUser?.id]);

  useEffect(() => { loadData(); }, [loadData]);

  /* ── Save core fields ── */
  const handleSave = async () => {
    if (!canEditCore) return;
    setSaving(true);
    try {
      await employeesApi.update(targetUser!.id, {
        firstName: form.firstName,
        lastName:  form.lastName,
        email:     form.email,
        phone:     form.phone,
        address:   form.address,
        biometricEnrollId: form.biometricEnrollId.trim() || null,
        permissionGroupId: form.permissionGroupId || null,
        isAttendanceExempt: form.isAttendanceExempt,
        canDriveFleet: form.canDriveFleet,
      });
      setSnackbar({ open: true, message: t('profileSaved'), severity: 'success' });
    } catch {
      setSnackbar({ open: true, message: 'Save failed. Please try again.', severity: 'error' });
    } finally {
      setSaving(false);
    }
  };

  /* ── Upload profile image ── */
  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !targetUser?.id) return;
    event.target.value = '';
    if (!file.type.startsWith('image/')) {
      setSnackbar({ open: true, message: 'تەنها فایلی وێنە مەشروعە', severity: 'error' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setSnackbar({ open: true, message: 'قەبارەی فایل دەبێت کەمتر لە ٥ مێگابایت بێت', severity: 'error' });
      return;
    }
    setAvatarUploading(true);
    try {
      const { avatarUrl } = await employeesApi.uploadAvatar(targetUser.id, file);
      setEmpData((prev: any) => prev ? { ...prev, avatar: avatarUrl } : prev);
      // Refresh session from /me to pick up the new avatar in context state
      await updateSession();
      setSnackbar({ open: true, message: 'وێنەی پرۆفایل نوێ کرایەوە', severity: 'success' });
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'بارکردنی وێنە شکست هێنا', severity: 'error' });
    } finally {
      setAvatarUploading(false);
    }
  };

  /* ── Upload new document ── */
  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !targetUser?.id) return;
    event.target.value = '';
    setUploading(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror   = reject;
        reader.readAsDataURL(file);
      });
      const doc = await documentsApi.create({
        employeeId:   targetUser.id,
        documentType: file.type || 'OTHER',
        fileName:     file.name,
        fileUrl:      base64,
      });
      setDocuments(prev => [...prev, doc]);
      setSnackbar({ open: true, message: t('uploadSuccess'), severity: 'success' });
    } catch {
      setSnackbar({ open: true, message: t('uploadFailed'), severity: 'error' });
    } finally {
      setUploading(false);
    }
  };

  /* ── Update existing doc (delete old, upload new) ── */
  const handleUpdateFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !updatingDocId || !targetUser?.id) return;
    event.target.value = '';
    setUploading(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror   = reject;
        reader.readAsDataURL(file);
      });
      await documentsApi.delete(updatingDocId);
      const doc = await documentsApi.create({
        employeeId:   targetUser.id,
        documentType: file.type || 'OTHER',
        fileName:     file.name,
        fileUrl:      base64,
      });
      setDocuments(prev => prev.filter(d => d.id !== updatingDocId).concat(doc));
      setSnackbar({ open: true, message: t('uploadSuccess'), severity: 'success' });
    } catch {
      setSnackbar({ open: true, message: t('uploadFailed'), severity: 'error' });
    } finally {
      setUploading(false);
      setUpdatingDocId(null);
    }
  };

  /* ── Delete document ── */
  const handleDelete = async (docId: string) => {
    try {
      await documentsApi.delete(docId);
      setDocuments(prev => prev.filter(d => d.id !== docId));
      setSnackbar({ open: true, message: t('deleteDocument') + ' ✓', severity: 'success' });
    } catch {
      setSnackbar({ open: true, message: 'Delete failed.', severity: 'error' });
    }
  };

  /* ── View / download ── */
  const handleView = (doc: any) => { setSelectedDoc(doc); setPreviewOpen(true); };
  const handleDownload = (doc: any) => {
    if (doc.fileUrl?.startsWith('data:')) {
      const a = document.createElement('a');
      a.href = doc.fileUrl;
      a.download = doc.fileName;
      a.click();
    }
    setSnackbar({ open: true, message: `${t('downloadDocument')}: ${doc.fileName}`, severity: 'info' });
  };

  /* ── Display helpers ── */
  const displayName = empData
    ? `${empData.firstName} ${empData.lastName}`
    : (targetUser?.name ?? '—');

  const roleLabel = (targetUser?.role ?? '').replace(/_/g, ' ');

  /* ─────────────── RENDER ─────────────── */
  return (
    <Box sx={{ p: { xs: 2, md: 4 }, pb: { xs: 10, md: 4 } }}>
      {/* Page header */}
      <Typography variant="h4" fontWeight={700} sx={{ mb: 0.5 }}>
        {isViewingOther ? `${t('personalDetails')}: ${displayName}` : t('personalDetails')}
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        {canEditCore
          ? (isViewingOther ? `${t('viewDocument')} ${displayName}` : t('saveChanges'))
          : t('personalDetails')}
      </Typography>

      {loading ? (
        /* Loading skeleton */
        <Grid container spacing={4}>
          <Grid size={{ xs: 12, md: 4 }}>
            <Skeleton variant="rounded" height={280} sx={{ borderRadius: 4 }} />
          </Grid>
          <Grid size={{ xs: 12, md: 8 }}>
            <Skeleton variant="rounded" height={200} sx={{ borderRadius: 4, mb: 3 }} />
            <Skeleton variant="rounded" height={180} sx={{ borderRadius: 4 }} />
          </Grid>
        </Grid>
      ) : (
        <Grid container spacing={4}>
          {/* ─── LEFT: Avatar Card ─── */}
          <Grid size={{ xs: 12, md: 4 }}>
            <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4, textAlign: 'center' }}>
              <CardContent sx={{ p: 4 }}>
                {/* Hidden avatar file input */}
                <input
                  type="file"
                  accept="image/*"
                  ref={profileImgRef}
                  style={{ display: 'none' }}
                  onChange={handleAvatarChange}
                />
                <Box sx={{ position: 'relative', display: 'inline-block', mb: 2 }}>
                  <Avatar
                    src={empData?.avatar ?? targetUser?.avatar}
                    sx={{ width: 120, height: 120, border: '4px solid', borderColor: 'divider' }}
                  />
                  {avatarUploading && (
                    <Box sx={{
                      position: 'absolute', inset: 0, borderRadius: '50%',
                      bgcolor: 'rgba(0,0,0,0.45)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <CircularProgress size={32} sx={{ color: '#fff' }} />
                    </Box>
                  )}
                  {canEditCore && (
                    <Tooltip title="وێنەی پرۆفایل گۆڕبکە">
                      <IconButton
                        size="small"
                        disabled={avatarUploading}
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); profileImgRef.current?.click(); }}
                        sx={{
                          position: 'absolute', bottom: 4, right: 4,
                          bgcolor: 'primary.main', color: 'white',
                          '&:hover': { bgcolor: 'primary.dark' },
                          '&.Mui-disabled': { bgcolor: 'action.disabledBackground' },
                        }}
                      >
                        <Camera size={18} />
                      </IconButton>
                    </Tooltip>
                  )}
                </Box>
                <Typography variant="h6" fontWeight={700}>{displayName}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{roleLabel}</Typography>
                <Divider sx={{ my: 2 }} />
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, textAlign: 'left' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <UserIcon size={16} color="#64748b" />
                    <Typography variant="caption" color="text.secondary">
                      {t('employeeId')}: {empData?.employeeId ?? '—'}
                    </Typography>
                  </Box>
                  {empData?.jobTitle && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                      <ShieldCheck size={16} color="#64748b" />
                      <Typography variant="caption" color="text.secondary">
                        {t('jobTitle')}: {empData.jobTitle}
                      </Typography>
                    </Box>
                  )}
                  {empData?.department?.name && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                      <MapPin size={16} color="#64748b" />
                      <Typography variant="caption" color="text.secondary">
                        {t('department')}: {empData.department.name}
                      </Typography>
                    </Box>
                  )}
                </Box>
              </CardContent>
            </Card>
          </Grid>

          {/* ─── RIGHT: Detail Cards ─── */}
          <Grid size={{ xs: 12, md: 8 }}>

            {/* Personal Details */}
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
              <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4, mb: 4 }}>
                <CardContent sx={{ p: 4 }}>
                  <Typography variant="h6" fontWeight={700} sx={{ mb: 3 }}>
                    {t('personalDetails')}
                  </Typography>
                  <Grid container spacing={3}>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        label={t('firstName')}
                        value={form.firstName}
                        onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))}
                        disabled={!canEditCore}
                        InputProps={{ readOnly: !canEditCore }}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        label={t('lastName')}
                        value={form.lastName}
                        onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))}
                        disabled={!canEditCore}
                        InputProps={{ readOnly: !canEditCore }}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        label={t('email')}
                        type="email"
                        value={form.email}
                        onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                        disabled={!canEditCore}
                        InputProps={{ readOnly: !canEditCore }}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        label={t('phoneNumber')}
                        value={form.phone}
                        onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                        disabled={!canEditCore}
                        InputProps={{
                          readOnly: !canEditCore,
                          startAdornment: <Phone size={16} color="#94a3b8" style={{ marginRight: 8 }} />,
                        }}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        label={t('homeAddress')}
                        value={form.address}
                        onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                        disabled={!canEditCore}
                        InputProps={{ readOnly: !canEditCore }}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        label="ژمارەی پەنجەمۆر / ID"
                        placeholder="PIN لە ئامێری ZKTeco"
                        value={form.biometricEnrollId}
                        onChange={e => setForm(f => ({ ...f, biometricEnrollId: e.target.value }))}
                        disabled={!canEditCore}
                        InputProps={{ readOnly: !canEditCore }}
                      />
                      {canEditCore && targetUser?.id && (
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<Fingerprint size={14} />}
                          onClick={() => setEnrollModalOpen(true)}
                          sx={{ mt: 1, borderRadius: 2, fontWeight: 600 }}
                        >
                          تۆمارکردنی پەنجەمۆر
                        </Button>
                      )}
                    </Grid>
                    { canEditCore && (
                      <Grid size={{ xs: 12 }}>
                        <FormControlLabel
                          control={
                            <Checkbox
                              checked={form.isAttendanceExempt}
                              onChange={(e) => setForm(f => ({ ...f, isAttendanceExempt: e.target.checked }))}
                              color="primary"
                            />
                          }
                          label={
                            <Box>
                              <Typography variant="body1">لێخۆشبوون لە پەنجەمۆر (Attendance Exempt)</Typography>
                              <Typography variant="caption" color="text.secondary" display="block">
                                ئەم کارمەندە لێخۆشبووە لە سزای دواکەوتن و نەهاتن. (Bypass attendance penalties)
                              </Typography>
                            </Box>
                          }
                        />
                        <FormControlLabel
                          control={
                            <Checkbox
                              checked={form.canDriveFleet}
                              onChange={(e) => setForm(f => ({ ...f, canDriveFleet: e.target.checked }))}
                              color="primary"
                            />
                          }
                          label={
                            <Box>
                              <Typography variant="body1">ڕێگەپێدان بۆ شۆفێری (Can Drive Fleet)</Typography>
                              <Typography variant="caption" color="text.secondary" display="block">
                                ئەم کارمەندە دەتوانێت ئۆتۆمبێلەکان سکان بکات و بەکاریان بهێنێت.
                              </Typography>
                            </Box>
                          }
                        />
                      </Grid>
                    )}
                  </Grid>
                </CardContent>
              </Card>
            </motion.div>

            {/* Emergency Contact */}
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.05 }}>
              <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4, mb: 4 }}>
                <CardContent sx={{ p: 4 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 3 }}>
                    <Star size={20} color="#ef4444" />
                    <Typography variant="h6" fontWeight={700}>{t('emergencyContact')}</Typography>
                  </Box>
                  <Grid container spacing={3}>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        label={t('contactName')}
                        value={form.contactName}
                        onChange={e => setForm(f => ({ ...f, contactName: e.target.value }))}
                        disabled={!canEditCore}
                        InputProps={{ readOnly: !canEditCore }}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        label={t('contactRelationship')}
                        value={form.relationship}
                        onChange={e => setForm(f => ({ ...f, relationship: e.target.value }))}
                        disabled={!canEditCore}
                        InputProps={{ readOnly: !canEditCore }}
                      />
                    </Grid>
                    <Grid size={{ xs: 12 }}>
                      <TextField
                        fullWidth
                        label={t('emergencyPhone')}
                        value={form.emergencyPhone}
                        onChange={e => setForm(f => ({ ...f, emergencyPhone: e.target.value }))}
                        disabled={!canEditCore}
                        InputProps={{ readOnly: !canEditCore }}
                      />
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>
            </motion.div>

            {/* Documents & Licenses — visible to ALL roles */}
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1 }}>
              <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4, mb: 4 }}>
                <CardContent sx={{ p: 4 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 3 }}>
                    <ShieldCheck size={20} color="#2b7cee" />
                    <Typography variant="h6" fontWeight={700}>{t('documentsAndLicenses')}</Typography>
                    {uploading && <CircularProgress size={18} sx={{ ml: 'auto' }} />}
                  </Box>

                  {/* Hidden file inputs */}
                  <input type="file" ref={fileInputRef}   style={{ display: 'none' }} onChange={handleFileChange} />
                  <input type="file" ref={updateFileRef}  style={{ display: 'none' }} onChange={handleUpdateFileChange} />

                  <Grid container spacing={2}>
                    {documents.length === 0 ? (
                      <Grid size={{ xs: 12 }}>
                        <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
                          {t('documentsAndLicenses')} — {t('loadingProfile').replace('...', '')} 0
                        </Typography>
                      </Grid>
                    ) : documents.map(doc => {
                      const { key: statusKey, color: statusColor } = getDocStatus(doc.expiryDate);
                      const expiryLabel = doc.expiryDate
                        ? new Date(doc.expiryDate).toLocaleDateString()
                        : '—';
                      return (
                        <Grid size={{ xs: 12 }} key={doc.id}>
                          <Box sx={{
                            p: 2, borderRadius: 2,
                            border: '1px solid', borderColor: 'divider',
                            display: 'flex', justifyContent: 'space-between',
                            alignItems: 'center', flexWrap: { xs: 'wrap', sm: 'nowrap' }, gap: 2,
                          }}>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography variant="body2" fontWeight={700} noWrap>
                                {doc.fileName}
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                {doc.documentType} · {t('expires')}: {expiryLabel}
                              </Typography>
                            </Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
                              <Chip
                                label={t(statusKey)}
                                size="small"
                                color={statusColor}
                                sx={{ fontWeight: 700, fontSize: 10, mr: 0.5 }}
                              />
                              <Tooltip title={t('viewDocument')}>
                                <IconButton size="small" color="primary" onClick={() => handleView(doc)}>
                                  <Eye size={17} />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title={t('downloadDocument')}>
                                <IconButton size="small" color="primary" onClick={() => handleDownload(doc)}>
                                  <Download size={17} />
                                </IconButton>
                              </Tooltip>

                              {/* Update + Delete: only for admins/HR */}
                              {canManageDocs && (
                                <>
                                  <Button
                                    size="small"
                                    variant="text"
                                    sx={{ fontWeight: 700, minWidth: 0 }}
                                    disabled={uploading}
                                    onClick={() => {
                                      setUpdatingDocId(doc.id);
                                      updateFileRef.current?.click();
                                    }}
                                  >
                                    {t('update')}
                                  </Button>
                                  <Tooltip title={t('deleteDocument')}>
                                    <IconButton size="small" color="error" onClick={() => handleDelete(doc.id)}>
                                      <Trash2 size={17} />
                                    </IconButton>
                                  </Tooltip>
                                </>
                              )}
                            </Box>
                          </Box>
                        </Grid>
                      );
                    })}

                    {/* Upload New Document — available to ALL roles */}
                    <Grid size={{ xs: 12 }}>
                      <Button
                        fullWidth
                        variant="outlined"
                        disabled={uploading}
                        onClick={() => fileInputRef.current?.click()}
                        startIcon={uploading ? <CircularProgress size={16} /> : <Upload size={18} />}
                        sx={{
                          py: 1.8,
                          borderStyle: 'dashed',
                          borderWidth: 2,
                          borderColor: 'divider',
                          color: 'text.secondary',
                          '&:hover': {
                            border: '2px dashed',
                            borderColor: 'primary.main',
                            color: 'primary.main',
                            bgcolor: 'primary.light',
                          },
                        }}
                      >
                        {uploading ? t('loadingProfile') : `+ ${t('uploadNewDocument')}`}
                      </Button>
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>
            </motion.div>

            {/* Save button — only for users who can edit */}
            {canEditCore && (
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button
                  variant="contained"
                  startIcon={saving ? <CircularProgress size={18} color="inherit" /> : <Save size={18} />}
                  disabled={saving}
                  onClick={handleSave}
                  sx={{ px: 4, py: 1.2 }}
                >
                  {t('saveChanges')}
                </Button>
              </Box>
            )}
          </Grid>
        </Grid>
      )}

      {/* ─── Document Preview Dialog ─── */}
      <Dialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: { borderRadius: 4 } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700, pr: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
            {isPdfDoc(selectedDoc)
              ? <FileText size={20} color="#e53e3e" style={{ flexShrink: 0 }} />
              : <ShieldCheck size={20} color="#3b82f6" style={{ flexShrink: 0 }} />
            }
            <Typography noWrap sx={{ fontWeight: 700, fontSize: '0.95rem' }}>
              {selectedDoc?.fileName}
            </Typography>
          </Box>
          <IconButton onClick={() => setPreviewOpen(false)} size="small" sx={{ flexShrink: 0 }}>
            <X size={20} />
          </IconButton>
        </DialogTitle>

        <DialogContent dividers sx={{ p: 0, minHeight: 420 }}>
          {/* ── Image ── */}
          {selectedDoc?.fileUrl?.startsWith('data:image') && !isPdfDoc(selectedDoc) ? (
            <Box sx={{ p: 2, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
              <Box component="img" src={selectedDoc.fileUrl} alt={selectedDoc.fileName}
                sx={{ maxWidth: '100%', maxHeight: 520, objectFit: 'contain', borderRadius: 2 }} />
            </Box>

          /* ── PDF ── */
          ) : isPdfDoc(selectedDoc) ? (
            isMobile || pdfFailed || !pdfBlobUrl ? (
              /* Mobile / fallback — Kurdish premium UI */
              <Box sx={{
                minHeight: 400, display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', p: 4, textAlign: 'center',
              }}>
                <Box sx={{
                  width: 96, height: 96, borderRadius: '50%',
                  bgcolor: 'rgba(229,62,62,0.08)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', mb: 2.5,
                }}>
                  <FileText size={52} color="#e53e3e" />
                </Box>
                <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.75 }}>
                  {selectedDoc?.fileName}
                </Typography>
                <Typography sx={{ color: 'text.secondary', mb: 0.5, fontSize: '0.9rem' }}>
                  پێشبینینی ڕاستەوخۆ بەردەست نییە
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  بۆ بینینی ئەم بەڵگەنامەیە، تکایە دوگمەی داگرتن دابگرە
                </Typography>
                <Button
                  variant="contained"
                  startIcon={<Download size={16} />}
                  onClick={() => { handleDownload(selectedDoc); setPreviewOpen(false); }}
                  sx={{ mt: 3, borderRadius: 2, px: 3 }}
                >
                  داگرتنی بەڵگەنامە
                </Button>
              </Box>
            ) : (
              /* Desktop — iframe with blob URL */
              <iframe
                key={pdfBlobUrl}
                src={pdfBlobUrl}
                title={selectedDoc?.fileName}
                style={{ width: '100%', height: 560, border: 'none', display: 'block' }}
                onError={() => setPdfFailed(true)}
              />
            )

          /* ── Other file types ── */
          ) : (
            <Box sx={{
              minHeight: 360, display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center', p: 4, textAlign: 'center',
            }}>
              <Box sx={{
                width: 80, height: 80, borderRadius: '50%',
                bgcolor: 'action.hover',
                display: 'flex', alignItems: 'center', justifyContent: 'center', mb: 2,
              }}>
                <ShieldCheck size={40} color="#94a3b8" />
              </Box>
              <Typography variant="body1" sx={{ fontWeight: 600, mb: 0.5 }}>
                {selectedDoc?.fileName}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t('expires')}: {selectedDoc?.expiryDate
                  ? new Date(selectedDoc.expiryDate).toLocaleDateString()
                  : '—'}
              </Typography>
            </Box>
          )}
        </DialogContent>

        <DialogActions sx={{ p: 2.5, gap: 1 }}>
          <Button onClick={() => setPreviewOpen(false)} color="inherit" sx={{ borderRadius: 2 }}>
            {t('close')}
          </Button>
          <Button
            variant="contained"
            startIcon={<Download size={18} />}
            onClick={() => { handleDownload(selectedDoc); setPreviewOpen(false); }}
            sx={{ borderRadius: 2 }}
          >
            {t('downloadDocument')}
          </Button>
        </DialogActions>
      </Dialog>

      <BiometricEnrollModal
        open={enrollModalOpen}
        onClose={() => setEnrollModalOpen(false)}
        employee={
          targetUser?.id
            ? {
                id: targetUser.id,
                name: `${form.firstName} ${form.lastName}`.trim() || empData?.name || targetUser.name || '',
                enrollId: form.biometricEnrollId || empData?.biometricEnrollId || null,
              }
            : null
        }
      />

      {/* ─── Snackbar ─── */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={5000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setSnackbar(s => ({ ...s, open: false }))}
          severity={snackbar.severity}
          sx={{ width: '100%' }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
