import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Box, Typography, Stepper, Step, StepLabel, Card, CardContent, Grid, TextField, Button, MenuItem, Avatar, Badge, IconButton, Dialog, DialogTitle, DialogContent, DialogActions, Chip, CircularProgress, Alert, InputAdornment, Autocomplete, Snackbar } from '@mui/material';
import { Camera, ChevronRight, ChevronLeft, Save, User, Briefcase, ShieldCheck, FileText, UploadCloud, CheckCircle2, Trash2, Info, GraduationCap, FileCheck, Eye, EyeOff, X, Search, Bell, UserCheck, Edit2, Sun, MapPin, Upload, Download, Plus } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { Checkbox, FormControlLabel } from '@mui/material';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { employeesApi, departmentsApi, documentsApi, rolesApi, biometricApi, ApiError } from '../services/api';
import BiometricEnrollModal, { InlineUsbEnrollBox, InlineUsbCaptureValue } from '../components/BiometricEnrollModal';
import imageCompression from 'browser-image-compression';

// Map of backend payload keys → onboarding step index, so when the server
// returns Zod field errors we can jump the user back to the right step.
const FIELD_TO_STEP: Record<string, number> = {
  firstName: 0, lastName: 0, email: 0, phone: 0, gender: 0, address: 0,
  password: 0, avatar: 0,
  departmentId: 1, jobTitle: 1, employeeId: 1, biometricEnrollId: 1, joiningDate: 1,
  employmentType: 1, baseSalary: 1, roleId: 1,
  licenseNumber: 1, issuingAuthority: 1, licenseExpiryDate: 1,
  annualLeaveBalance: 1, sickLeaveBalance: 1,
};

// UI-side names of fields the form uses for some payload keys.
const PAYLOAD_TO_UI_FIELD: Record<string, string> = {
  jobTitle: 'jobRole',
};

const JOB_TITLE_SUGGESTIONS = [
  'Manager', 'Team Lead', 'Senior Engineer', 'Analyst', 'Consultant',
  'Coordinator', 'Specialist', 'Developer', 'Designer',
  'Administrator', 'Receptionist', 'HR Officer', 'Accountant',
  'Security Officer', 'Operations Lead', 'Project Manager',
];

export default function AddEmployee() {
  const { t } = useLanguage();
  const { mode } = useThemeMode();
  const { user } = useAuth();
  const isDeptHead = user?.role === 'DEPT_HEAD' || (user?.roleName || '').toUpperCase() === 'DEPARTMENT_HEAD' || (user?.roleName || '').toUpperCase() === 'DEPT_HEAD';
  // Auto-suggest next non-overlapping employee Enroll ID (1..9999)
  useEffect(() => {
    biometricApi.getNextEnrollId('employee')
      .then((res) => {
        if (res?.nextEnrollId) {
          setFormData((f) => (f.biometricEnrollId ? f : { ...f, biometricEnrollId: res.nextEnrollId }));
        }
      })
      .catch(() => {});
  }, []);

  const steps = [t('personalInfo'), t('jobDetails'), t('documents'), t('review')];
  const [activeStep, setActiveStep] = useState(0);
  const [declaration, setDeclaration] = useState(false);
  const [departments, setDepartments] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [usbEnroll, setUsbEnroll] = useState<InlineUsbCaptureValue>({
    usbTemplateBase64: '',
    fingerIndex: 6,
    cardNo: '',
    fpVersion: '10.0',
    autoSyncBiometrics: true,
  });
  const [createdForRemoteEnroll, setCreatedForRemoteEnroll] = useState<{
    id: string;
    name: string;
    enrollId?: string | null;
  } | null>(null);
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    gender: 'MALE',
    address: '',
    departmentId: '',
    jobRole: '',
    employeeId: '',
    biometricEnrollId: '',
    joiningDate: new Date().toISOString().split('T')[0],
    employmentType: 'FULL_TIME',
    baseSalary: '',
    licenseNumber: '',
    issuingAuthority: '',
    licenseExpiryDate: '',
    roleId: '',
    password: '',
    confirmPassword: '',
    annualLeaveBalance: '14',
    sickLeaveBalance: '7',
    isAttendanceExempt: false,
    canDriveFleet: false,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({ open: false, message: '', severity: 'success' });

  interface PendingDoc {
    localId: string;
    documentType: string;
    fileName: string;
    fileUrl: string;
    size: string;
    mimeType: string;
  }
  const [pendingDocs, setPendingDocs] = useState<PendingDoc[]>([]);
  const [docFormType, setDocFormType] = useState('');
  const [docFormFile, setDocFormFile] = useState<File | null>(null);
  const [viewingDoc, setViewingDoc] = useState<PendingDoc | null>(null);
  const [pdfFailed,  setPdfFailed]  = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [compressingAvatar, setCompressingAvatar] = useState(false);

  const isMobile = useMemo(() => typeof window !== 'undefined' && window.innerWidth < 768, []);

  const isPdfDoc = (doc: PendingDoc | null) => {
    if (!doc) return false;
    const name = (doc.fileName || '').toLowerCase();
    return doc.mimeType === 'application/pdf' ||
           doc.mimeType === 'application/octet-stream' && name.endsWith('.pdf') ||
           name.endsWith('.pdf');
  };

  const pdfBlobUrl = useMemo(() => {
    if (!viewingDoc || !isPdfDoc(viewingDoc)) return null;
    const src = viewingDoc.fileUrl;
    if (!src?.startsWith('data:')) return src || null;
    try {
      const [, b64] = src.split(',');
      const binary  = atob(b64);
      const bytes   = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    } catch { return null; }
  }, [viewingDoc]);

  useEffect(() => {
    setPdfFailed(false);
    return () => { if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl); };
  }, [pdfBlobUrl]);

  const [stepErrors, setStepErrors] = useState<Record<string, string>>({});
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const [deptsData, rolesData] = await Promise.all([
          departmentsApi.getAll().catch(() => []),
          rolesApi.getAll().catch(() => [])
        ]);

        const validDepts = Array.isArray(deptsData) ? deptsData : [];
        setDepartments(validDepts);
        if (isDeptHead && user?.departmentId) {
          setFormData(f => ({ ...f, departmentId: user.departmentId }));
        } else if (validDepts.length > 0) {
          setFormData(f => ({ ...f, departmentId: validDepts[0].id }));
        }

        const validRoles = Array.isArray(rolesData) ? rolesData : [];
        setRoles(validRoles);
        const defaultRole = validRoles.find((r: any) => r.isDefault) || validRoles.find((r: any) => r.name === 'STAFF') || validRoles[0];
        if (defaultRole) setFormData(f => ({ ...f, roleId: defaultRole.id }));

      } catch (err) {
        console.error('Failed to load initial form data:', err);
        setFetchError('Failed to load form data. Please refresh or try again later.');
      }
    };
    fetchInitialData();
  }, [isDeptHead, user?.departmentId]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    try {
      setCompressingAvatar(true);
      const options = {
        maxSizeMB: 0.2, // 200KB limit
        maxWidthOrHeight: 800,
        useWebWorker: true,
      };
      
      const compressedFile = await imageCompression(file, options);
      
      const reader = new FileReader();
      reader.onload = (ev) => setAvatarPreview(ev.target?.result as string);
      reader.readAsDataURL(compressedFile);
    } catch (error) {
      console.error('Error compressing avatar image:', error);
      setSnackbar({ open: true, message: 'هەڵە لە بچووککردنەوەی وێنەکەدا ڕوویدا', severity: 'error' });
    } finally {
      setCompressingAvatar(false);
    }
  };

  const validateStep1 = (): Record<string, string> => {
    const errs: Record<string, string> = {};
    if (!formData.firstName.trim()) errs.firstName = 'ناوی یەکەم پێویستە';
    if (!formData.lastName.trim()) errs.lastName = 'ناوی دووەم پێویستە';
    if (!formData.email.trim()) errs.email = 'ئیمەیڵ پێویستە';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) errs.email = 'ئیمەیڵێکی دروست بنووسە';
    if (!formData.password) errs.password = 'وشەی نهێنی پێویستە';
    // Server requires ≥8 chars (createEmployeeSchema). Keep client in sync.
    else if (formData.password.length < 8) errs.password = 'دەبێت لانیکەم ٨ پیت بێت';
    if (!formData.confirmPassword) errs.confirmPassword = 'تکایە وشەی نهێنی دووبارە بنووسە';
    else if (formData.password !== formData.confirmPassword) errs.confirmPassword = 'وشە نهێنییەکان یەکسان نین';
    return errs;
  };

  const validateStep2 = (): Record<string, string> => {
    const errs: Record<string, string> = {};
    if (!formData.departmentId) errs.departmentId = 'تکایە بەشێک هەڵبژێرە';
    if (!formData.jobRole.trim()) errs.jobRole = 'ناوی کار پێویستە';
    if (!formData.roleId) errs.roleId = 'تکایە ڕۆڵێک هەڵبژێرە';
    return errs;
  };

  const handleNext = () => {
    let errs: Record<string, string> = {};
    if (activeStep === 0) errs = validateStep1();
    if (activeStep === 1) errs = validateStep2();
    if (Object.keys(errs).length > 0) {
      setStepErrors(errs);
      return;
    }
    setStepErrors({});
    setActiveStep((prev) => prev + 1);
  };

  const handleBack = () => {
    setStepErrors({});
    setActiveStep((prev) => prev - 1);
  };

  const handleInputChange = (field: string) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData(prev => ({ ...prev, [field]: event.target.value }));
    if (stepErrors[field]) setStepErrors(prev => { const n = { ...prev }; delete n[field]; return n; });
  };

  const DOC_TYPES = [
    'مۆڵەتی پیشەیی', 'کارتی نیشتمانی', 'بڕوانامەی ئەکادیمی',
    'پشکنینی پێشینە', 'بڕوانامەی پیشەیی',
    'پاسپۆرت', 'مۆڵەتی کارکردن', 'کارتی دڵنیایی (بیمە)',
    'تۆماری کوتان (ڤاکسین)', 'ئەوانی تر',
  ];

  const handleAddDocument = () => {
    if (!docFormFile || !docFormType) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const fileUrl = e.target?.result as string;
      const doc: PendingDoc = {
        localId: Math.random().toString(36).substr(2, 9),
        documentType: docFormType,
        fileName: docFormFile.name,
        fileUrl,
        size: docFormFile.size < 1024 * 1024
          ? `${(docFormFile.size / 1024).toFixed(0)} KB`
          : `${(docFormFile.size / (1024 * 1024)).toFixed(1)} MB`,
        mimeType: docFormFile.type,
      };
      setPendingDocs(prev => [...prev, doc]);
      setDocFormType('');
      setDocFormFile(null);
    };
    reader.readAsDataURL(docFormFile);
  };

  const handleDownloadDoc = (doc: PendingDoc) => {
    const a = document.createElement('a');
    a.href = doc.fileUrl;
    a.download = doc.fileName;
    a.click();
  };

  const [isSubmitted, setIsSubmitted] = useState(false);

  const handleComplete = async () => {
    // All validation errors are shown inline in step 4
    if (!declaration) {
      setSubmitError('پێش ناردن، تکایە ڕەزامەندی فۆڕم نیشان بکە.');
      return;
    }
    if (!formData.firstName || !formData.lastName || !formData.email) {
      setSubmitError('زانیارییە کەسییەکان تەواو نین. تکایە بگەڕێوە بۆ هەنگاوی ١.');
      setActiveStep(0);
      return;
    }
    if (!formData.departmentId) {
      setSubmitError('زانیاری کارەکە تەواو نییە. تکایە بگەڕێوە بۆ هەنگاوی ٢.');
      setActiveStep(1);
      return;
    }
    if (!formData.jobRole.trim()) {
      setSubmitError('ناوی کار پێویستە. تکایە بگەڕێوە بۆ هەنگاوی ٢.');
      setActiveStep(1);
      return;
    }
    if (!formData.roleId) {
      setSubmitError('تکایە ڕۆڵێک هەڵبژێرە. بگەڕێوە بۆ هەنگاوی ٢.');
      setActiveStep(1);
      return;
    }
    if (!formData.password || formData.password.length < 8) {
      setSubmitError('وشەی نهێنی دەبێت لانیکەم ٨ پیت بێت. تکایە بگەڕێوە بۆ هەنگاوی ١.');
      setActiveStep(0);
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      setSubmitError('وشە نهێنییەکان یەکسان نین. تکایە بگەڕێوە بۆ هەنگاوی ١.');
      setActiveStep(0);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      // Build a strict, schema-aligned payload:
      //  • Numeric fields are real Numbers (Zod .strict rejects strings).
      //  • Empty optional strings become undefined so they're omitted entirely.
      //  • UI-only state (`confirmPassword`, stepErrors, avatarPreview state name)
      //    is never sent — we only forward the canonical `avatar` column.
      const toNumber = (v: string, fallback: number) => {
        const n = Number(v);
        return Number.isFinite(n) ? n : fallback;
      };
      const opt = (v: string) => (v && v.trim() !== '' ? v.trim() : undefined);

      const payload: Record<string, unknown> = {
        firstName:        formData.firstName.trim(),
        lastName:         formData.lastName.trim(),
        email:            formData.email.trim(),
        phone:            opt(formData.phone),
        gender:           formData.gender ? formData.gender : undefined,
        address:          opt(formData.address),
        departmentId:     formData.departmentId,
        jobTitle:         formData.jobRole.trim(),
        employeeId:       opt(formData.employeeId),
        biometricEnrollId: opt(formData.biometricEnrollId),
        ...(usbEnroll.usbTemplateBase64.trim()
          ? { usbTemplateBase64: usbEnroll.usbTemplateBase64.trim() }
          : {}),
        ...(usbEnroll.cardNo.trim() ? { cardNo: usbEnroll.cardNo.trim() } : {}),
        fingerIndex: usbEnroll.fingerIndex,
        fpVersion: usbEnroll.fpVersion || '10.0',
        autoSyncBiometrics: usbEnroll.autoSyncBiometrics,
        joiningDate:      formData.joiningDate,
        employmentType:   formData.employmentType,
        baseSalary:       toNumber(formData.baseSalary, 0),
        licenseNumber:    opt(formData.licenseNumber),
        issuingAuthority: opt(formData.issuingAuthority),
        licenseExpiryDate: opt(formData.licenseExpiryDate),
        roleId:           formData.roleId,
        password:         formData.password,
        annualLeaveBalance: toNumber(formData.annualLeaveBalance, 14),
        sickLeaveBalance:   toNumber(formData.sickLeaveBalance, 7),
      };
      if (avatarPreview) payload.avatar = avatarPreview;
      // Strip undefined keys so the strict schema receives a minimal payload.
      Object.keys(payload).forEach((k) => payload[k] === undefined && delete payload[k]);

      const createdEmployee = await employeesApi.create(payload);
      for (const doc of pendingDocs) {
        try {
          await documentsApi.create({
            employeeId: createdEmployee.id,
            documentType: doc.documentType,
            fileName: doc.fileName,
            fileUrl: doc.fileUrl,
          });
        } catch (docErr) {
          console.warn('Document upload failed:', doc.fileName, docErr);
        }
      }
      setSnackbar({ open: true, message: 'کارمەند بە سەرکەوتوویی تۆمارکرا! گەڕانەوە…', severity: 'success' });
      setTimeout(() => {
        setIsSubmitted(true);
        setTimeout(() => navigate('/staff'), 2500);
      }, 800);
    } catch (err: any) {
      // If the backend returned Zod field issues, surface them on the matching
      // inputs and jump back to the earliest failing step so the user can fix.
      if (err instanceof ApiError && err.details.length > 0) {
        const fieldErrs: Record<string, string> = {};
        let earliestStep = activeStep;
        for (const issue of err.details) {
          const payloadKey = (issue.path || '').split('.')[0];
          const uiKey = PAYLOAD_TO_UI_FIELD[payloadKey] || payloadKey;
          if (uiKey && !fieldErrs[uiKey]) fieldErrs[uiKey] = issue.message;
          const step = FIELD_TO_STEP[payloadKey];
          if (typeof step === 'number' && step < earliestStep) earliestStep = step;
        }
        setStepErrors((prev) => ({ ...prev, ...fieldErrs }));
        setActiveStep(earliestStep);
      }
      const msg = err?.message || 'هەڵە لە تۆمارکردندا. تکایە زانیارییەکان پشکنە و دووبارە هەوڵبدەرەوە.';
      setSubmitError(msg);
      setSnackbar({ open: true, message: msg, severity: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  
  if (isSubmitted) {
    return (
      <Box
        dir="rtl"
        sx={{
          height: '80vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          p: 4,
          fontFamily: '"Noto Kufi Arabic", "Segoe UI", sans-serif',
        }}
      >
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }}>
          <Box
            sx={{
              width: 120,
              height: 120,
              borderRadius: '50%',
              bgcolor: mode === 'light' ? 'success.light' : 'rgba(34, 197, 94, 0.1)',
              color: 'success.main',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              mb: 4,
              boxShadow: '0 20px 40px rgba(34, 197, 94, 0.2)',
            }}
          >
            <CheckCircle2 size={64} />
          </Box>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25, duration: 0.4 }}
        >
          <Typography
            variant="h3"
            sx={{
              fontWeight: 800,
              mb: 1.5,
              fontFamily: '"Noto Kufi Arabic", "Segoe UI", sans-serif',
              color: 'success.main',
              letterSpacing: '-0.5px',
            }}
          >
            تۆمارکردن سەرکەوتوو بوو!
          </Typography>
          <Typography
            variant="body1"
            color="text.secondary"
            sx={{
              maxWidth: 480,
              mb: 4,
              lineHeight: 1.9,
              fontFamily: '"Noto Kufi Arabic", "Segoe UI", sans-serif',
              fontSize: '1rem',
            }}
          >
            کارمەندە نوێیەکە بە سەرکەوتوویی لە سیستەمەکەدا تۆمارکرا.
            <br />
            خەریکی گەڕانەوە...
          </Typography>
          <Button
            variant="contained"
            color="success"
            size="large"
            onClick={() => navigate('/staff')}
            sx={{
              borderRadius: 3,
              px: 5,
              py: 1.25,
              fontWeight: 700,
              fontSize: '0.95rem',
              fontFamily: '"Noto Kufi Arabic", "Segoe UI", sans-serif',
              boxShadow: '0 8px 20px rgba(34,197,94,0.3)',
              '&:hover': { boxShadow: '0 10px 24px rgba(34,197,94,0.4)' },
            }}
          >
            گەڕانەوە بۆ لیستی کارمەندان
          </Button>
        </motion.div>
      </Box>
    );
  }


  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 1000, mx: 'auto' }}>
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert severity={snackbar.severity} variant="filled" onClose={() => setSnackbar(s => ({ ...s, open: false }))}>
          {snackbar.message}
        </Alert>
      </Snackbar>

      <Dialog open={!!viewingDoc} onClose={() => setViewingDoc(null)} maxWidth="md" fullWidth
        PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pr: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
            {isPdfDoc(viewingDoc)
              ? <FileText size={20} color="#e53e3e" style={{ flexShrink: 0 }} />
              : <FileText size={20} color="#3b82f6" style={{ flexShrink: 0 }} />
            }
            <Box sx={{ minWidth: 0 }}>
              <Typography fontWeight={700} noWrap>{viewingDoc?.fileName}</Typography>
              <Typography variant="caption" color="text.secondary">{viewingDoc?.documentType} · {viewingDoc?.size}</Typography>
            </Box>
          </Box>
          <IconButton onClick={() => setViewingDoc(null)} size="small" sx={{ flexShrink: 0 }}><X size={20} /></IconButton>
        </DialogTitle>

        <DialogContent dividers sx={{ p: 0, minHeight: 400 }}>
          {/* ── Image ── */}
          {viewingDoc?.mimeType?.startsWith('image/') && !isPdfDoc(viewingDoc) ? (
            <Box sx={{ p: 2, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
              <img src={viewingDoc.fileUrl} alt={viewingDoc.fileName}
                style={{ maxWidth: '100%', maxHeight: 500, borderRadius: 8, objectFit: 'contain' }} />
            </Box>

          /* ── PDF ── */
          ) : isPdfDoc(viewingDoc) ? (
            isMobile || pdfFailed || !pdfBlobUrl ? (
              /* Mobile / fallback — Kurdish premium UI */
              <Box sx={{
                minHeight: 380, display: 'flex', flexDirection: 'column',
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
                  {viewingDoc?.fileName}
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
                  onClick={() => viewingDoc && handleDownloadDoc(viewingDoc)}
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
                title={viewingDoc?.fileName}
                style={{ width: '100%', height: 560, border: 'none', display: 'block' }}
                onError={() => setPdfFailed(true)}
              />
            )

          /* ── Other types ── */
          ) : (
            <Box sx={{ p: 4, textAlign: 'center' }}>
              <FileText size={56} color="#94a3b8" style={{ marginBottom: 12 }} />
              <Typography variant="body2" color="text.secondary">
                بۆ بینینی ئەم بەڵگەنامەیە، تکایە دوگمەی داگرتن دابگرە
              </Typography>
            </Box>
          )}
        </DialogContent>

        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button startIcon={<Download size={16} />} onClick={() => viewingDoc && handleDownloadDoc(viewingDoc)} variant="outlined"
            sx={{ borderRadius: 2 }}>
            داگرتن
          </Button>
          <Button onClick={() => setViewingDoc(null)} variant="contained" sx={{ borderRadius: 2 }}>داخستن</Button>
        </DialogActions>
      </Dialog>

      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>{t('addNewEmployee')}</Typography>
        <Typography variant="body1" color="text.secondary">{t('registerNewStaff')}</Typography>
      </Box>

      {fetchError && (
        <Alert severity="error" sx={{ mb: 4, borderRadius: 2 }}>
          {fetchError}
        </Alert>
      )}

      <Stepper activeStep={activeStep} orientation={window.innerWidth < 600 ? 'vertical' : 'horizontal'} sx={{ mb: 6 }}>
        {steps.map((label) => (<Step key={label}><StepLabel>{label}</StepLabel></Step>))}
      </Stepper>

      <Card>
        <CardContent sx={{ p: { xs: 2, md: 4 } }}>
          <AnimatePresence mode="wait">
            {activeStep === 0 && (
              <motion.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.3 }}>
                <Grid container spacing={4}>
                  {/* ── Profile Picture ─────────────────────────── */}
                  <Grid size={{ xs: 12, md: 4 }} sx={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', pt: 1 }}>
                    <input ref={avatarInputRef} type="file" accept="image/*" hidden onChange={handleAvatarChange} />
                    <Badge
                      overlap="circular"
                      anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
                      badgeContent={
                        <IconButton
                          size="small"
                          onClick={() => !compressingAvatar && avatarInputRef.current?.click()}
                          disabled={compressingAvatar}
                          sx={{
                            bgcolor: 'primary.main',
                            color: 'white',
                            width: 36, height: 36,
                            boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
                            border: '2px solid',
                            borderColor: 'background.paper',
                            '&:hover': { bgcolor: 'primary.dark' },
                            '&.Mui-disabled': { bgcolor: 'primary.light', color: 'white' }
                          }}
                        >
                          {compressingAvatar ? <CircularProgress size={16} color="inherit" /> : <Camera size={16} />}
                        </IconButton>
                      }
                    >
                      <Avatar
                        src={avatarPreview || undefined}
                        onClick={() => !compressingAvatar && avatarInputRef.current?.click()}
                        sx={{
                          width: 140, height: 140,
                          mb: 0,
                          opacity: compressingAvatar ? 0.6 : 1,
                          bgcolor: avatarPreview ? 'transparent' : (mode === 'light' ? 'grey.100' : 'rgba(255,255,255,0.08)'),
                          color: 'grey.400',
                          cursor: 'pointer',
                          border: '3px solid',
                          borderColor: avatarPreview ? 'primary.main' : 'divider',
                          transition: 'border-color 0.2s',
                          '&:hover': { borderColor: 'primary.main', opacity: 0.9 },
                        }}
                      >
                        {!avatarPreview && <User size={56} />}
                      </Avatar>
                    </Badge>
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: 'block' }}>
                      {avatarPreview ? 'Photo selected — click to change' : 'Click avatar to upload photo'}
                    </Typography>
                    <Typography variant="caption" color="text.disabled" sx={{ display: 'block' }}>
                      JPG, PNG, WEBP (max 5 MB)
                    </Typography>
                  </Grid>

                  {/* ── Personal Fields ─────────────────────────── */}
                  <Grid size={{ xs: 12, md: 8 }}>
                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth required
                          label={t('firstName')}
                          value={formData.firstName}
                          onChange={handleInputChange('firstName')}
                          error={!!stepErrors.firstName}
                          helperText={stepErrors.firstName}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth required
                          label={t('lastName')}
                          value={formData.lastName}
                          onChange={handleInputChange('lastName')}
                          error={!!stepErrors.lastName}
                          helperText={stepErrors.lastName}
                        />
                      </Grid>
                      <Grid size={{ xs: 12 }}>
                        <TextField
                          fullWidth required
                          label={t('emailAddress')}
                          type="email"
                          value={formData.email}
                          onChange={handleInputChange('email')}
                          error={!!stepErrors.email}
                          helperText={stepErrors.email}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth required
                          label={t('password')}
                          type={showPassword ? 'text' : 'password'}
                          value={formData.password}
                          onChange={handleInputChange('password')}
                          error={!!stepErrors.password}
                          helperText={stepErrors.password}
                          InputProps={{
                            endAdornment: (
                              <InputAdornment position="end">
                                <IconButton size="small" onClick={() => setShowPassword(v => !v)} edge="end" tabIndex={-1}>
                                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                </IconButton>
                              </InputAdornment>
                            )
                          }}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth required
                          label={t('confirmPassword')}
                          type={showPassword ? 'text' : 'password'}
                          value={formData.confirmPassword}
                          onChange={handleInputChange('confirmPassword')}
                          error={!!stepErrors.confirmPassword}
                          helperText={stepErrors.confirmPassword}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField fullWidth label={t('phoneNumber')} value={formData.phone} onChange={handleInputChange('phone')} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField fullWidth select label={t('gender')} value={formData.gender} onChange={handleInputChange('gender')}>
                          <MenuItem value="MALE">{t('male')}</MenuItem>
                          <MenuItem value="FEMALE">{t('female')}</MenuItem>
                        </TextField>
                      </Grid>
                      <Grid size={{ xs: 12 }}>
                        <TextField fullWidth multiline rows={3} label={t('homeAddress')} value={formData.address} onChange={handleInputChange('address')} />
                      </Grid>
                    </Grid>
                  </Grid>
                </Grid>
              </motion.div>
            )}

            {activeStep === 1 && (
              <motion.div key="step2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.3 }}>
                {(!departments || departments.length === 0) && (
                  <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }}>
                    You must create at least one Department in the settings before adding employees.
                  </Alert>
                )}
                <Grid container spacing={3}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth required select
                      label={t('department')}
                      value={formData.departmentId}
                      onChange={handleInputChange('departmentId')}
                      error={!!stepErrors.departmentId}
                      helperText={stepErrors.departmentId}
                      disabled={isDeptHead}
                    >
                      {departments?.map(d => <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>) || []}
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Autocomplete
                      freeSolo
                      options={JOB_TITLE_SUGGESTIONS}
                      value={formData.jobRole}
                      onChange={(_, newValue) => {
                        setFormData(f => ({ ...f, jobRole: newValue || '' }));
                        if (stepErrors.jobRole) setStepErrors(p => { const n = { ...p }; delete n.jobRole; return n; });
                      }}
                      onInputChange={(_, newInputValue) => {
                        setFormData(f => ({ ...f, jobRole: newInputValue }));
                        if (stepErrors.jobRole) setStepErrors(p => { const n = { ...p }; delete n.jobRole; return n; });
                      }}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          required
                          label={t('jobTitle')}
                          placeholder={t('selectOrTypeTitle')}
                          error={!!stepErrors.jobRole}
                          helperText={stepErrors.jobRole}
                        />
                      )}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth label={t('employeeId')} placeholder={t('autoGeneratedIfBlank')} value={formData.employeeId} onChange={handleInputChange('employeeId')} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      label="ژمارەی پەنجەمۆر / ID"
                      placeholder="Auto (1..9999)"
                      value={formData.biometricEnrollId}
                      onChange={handleInputChange('biometricEnrollId')}
                      error={!!stepErrors.biometricEnrollId}
                      helperText={stepErrors.biometricEnrollId || 'ئۆتۆماتیک: ١ تا ٩٩٩٩ (جیاواز لە خوێندکاران)'}
                    />
                  </Grid>
                  <Grid size={{ xs: 12 }} sx={{ my: 0.5 }}>
                    <InlineUsbEnrollBox
                      value={usbEnroll}
                      onChange={setUsbEnroll}
                      enrollHint="دەتوانیت پەنجەمۆر بە USB (ZK8500R) لێرە وەربگریت پێش کلیککردن لە پاشەکەوتکردن."
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth type="date" label={t('joiningDate')} InputLabelProps={{ shrink: true }} value={formData.joiningDate} onChange={handleInputChange('joiningDate')} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth select label={t('employmentType')} value={formData.employmentType} onChange={handleInputChange('employmentType')}>
                      <MenuItem value="FULL_TIME">{t('fullTime')}</MenuItem>
                      <MenuItem value="PART_TIME">{t('partTime')}</MenuItem>
                      <MenuItem value="CONTRACT">{t('contract')}</MenuItem>
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth required
                      label={t('baseSalary')}
                      type="number"
                      placeholder={t('monthlyAmountIQD')}
                      value={formData.baseSalary}
                      onChange={handleInputChange('baseSalary')}
                      error={!!stepErrors.baseSalary}
                      helperText={stepErrors.baseSalary}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth required select
                      label={t('roleLabel')}
                      value={formData.roleId}
                      onChange={handleInputChange('roleId')}
                      error={!!stepErrors.roleId}
                      helperText={stepErrors.roleId || (!roles || roles.length === 0 ? 'Loading roles…' : '')}
                    >
                      {Array.from(new Map((roles || []).map(r => [r.name, r])).values()).map(r => (
                        <MenuItem key={r.id} value={r.id}>{r.name}</MenuItem>
                      ))}
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      type="number"
                      label={t('annualLeaveBalanceLabel')}
                      placeholder={t('annualLeaveDaysPlaceholder')}
                      value={formData.annualLeaveBalance}
                      onChange={handleInputChange('annualLeaveBalance')}
                      inputProps={{ min: 0, max: 365 }}
                      helperText={t('defaultDays14')}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      type="number"
                      label={t('sickLeaveBalanceLabel')}
                      placeholder={t('sickLeaveDaysPlaceholder')}
                      value={formData.sickLeaveBalance}
                      onChange={handleInputChange('sickLeaveBalance')}
                      inputProps={{ min: 0, max: 365 }}
                      helperText={t('defaultDays7')}
                    />
                  </Grid>
                  { (user?.role === 'SUPER_ADMIN' || user?.role === 'HR_MANAGER' || (user?.roleName || '').toUpperCase() === 'HR_MANAGER') && (
                    <Grid size={{ xs: 12 }}>
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={formData.isAttendanceExempt}
                            onChange={(e) => setFormData(f => ({ ...f, isAttendanceExempt: e.target.checked }))}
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
                            checked={formData.canDriveFleet}
                            onChange={(e) => setFormData(f => ({ ...f, canDriveFleet: e.target.checked }))}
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
              </motion.div>
            )}

            {activeStep === 2 && (
              <motion.div key="step3" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.3 }}>
                <Box sx={{ mb: 3 }}>
                  <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>{t('documentsCompliance')}</Typography>
                  <Typography variant="body2" color="text.secondary">{t('uploadMandatoryDocs')}</Typography>
                </Box>

                {/* ── Add Document Row ─────────────────────────────── */}
                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center', mb: 3, p: 2.5, border: '1px dashed', borderColor: 'divider', borderRadius: 2, bgcolor: mode === 'light' ? 'grey.50' : 'rgba(255,255,255,0.02)' }}>
                  <TextField
                    select
                    label={t('documentType')}
                    value={docFormType}
                    onChange={e => setDocFormType(e.target.value)}
                    sx={{ flex: '1 1 200px', minWidth: 180 }}
                    size="small"
                  >
                    {DOC_TYPES.map(dt => <MenuItem key={dt} value={dt}>{dt}</MenuItem>)}
                  </TextField>

                  <Button
                    component="label"
                    variant="outlined"
                    startIcon={<UploadCloud size={16} />}
                    size="small"
                    sx={{ flex: '1 1 160px', py: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                  >
                    {docFormFile ? docFormFile.name.slice(0, 22) + (docFormFile.name.length > 22 ? '…' : '') : 'هەڵبژاردنی فایل'}
                    <input type="file" hidden onChange={e => setDocFormFile(e.target.files?.[0] || null)} />
                  </Button>

                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<Plus size={16} />}
                    onClick={handleAddDocument}
                    disabled={!docFormType || !docFormFile}
                    sx={{ flexShrink: 0 }}
                  >
                    زیادکردنی بەڵگەنامە
                  </Button>
                </Box>

                {/* ── Attached Documents List ─────────────────────── */}
                {pendingDocs.length === 0 ? (
                  <Box sx={{ py: 4, textAlign: 'center', color: 'text.disabled' }}>
                    <FileText size={36} style={{ marginBottom: 8, opacity: 0.3 }} />
                    <Typography variant="body2">هیچ بەڵگەنامەیەک هاوپێچ نەکراوە.</Typography>
                  </Box>
                ) : (
                  <Box sx={{ mb: 3 }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', mb: 1.5 }}>
                      Attached Documents ({pendingDocs.length})
                    </Typography>
                    {pendingDocs.map(doc => (
                      <Box key={doc.localId} sx={{ display: 'flex', alignItems: 'center', gap: 2, p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 2, mb: 1, bgcolor: 'background.paper', transition: 'all 0.2s', '&:hover': { boxShadow: 1 } }}>
                        <Box sx={{ p: 1, bgcolor: 'primary.main', borderRadius: 1, color: 'white', flexShrink: 0 }}>
                          {doc.mimeType?.startsWith('image/') ? <Camera size={18} /> : <FileText size={18} />}
                        </Box>
                        <Box sx={{ flex: 1, overflow: 'hidden' }}>
                          <Typography variant="body2" sx={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.fileName}</Typography>
                          <Typography variant="caption" color="text.secondary">{doc.documentType} · {doc.size}</Typography>
                        </Box>
                        <Box sx={{ display: 'flex', gap: 0.5, flexShrink: 0 }}>
                          <IconButton size="small" title={t('viewTooltip')} onClick={() => setViewingDoc(doc)} sx={{ color: 'primary.main' }}><Eye size={16} /></IconButton>
                          <IconButton size="small" title={t('downloadTooltip')} onClick={() => handleDownloadDoc(doc)} sx={{ color: 'text.secondary' }}><Download size={16} /></IconButton>
                          <IconButton size="small" title={t('removeTooltip')} onClick={() => setPendingDocs(p => p.filter(d => d.localId !== doc.localId))} sx={{ color: 'error.main' }}><Trash2 size={16} /></IconButton>
                        </Box>
                      </Box>
                    ))}
                  </Box>
                )}

                {/* ── License Fields ──────────────────────────────── */}
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', mb: 2, mt: 1 }}>
                  Primary License Info
                </Typography>
                <Grid container spacing={3}>
                  <Grid size={{ xs: 12, md: 4 }}>
                    <TextField fullWidth label={t('licenseNumber')} value={formData.licenseNumber} onChange={handleInputChange('licenseNumber')} />
                  </Grid>
                  <Grid size={{ xs: 12, md: 4 }}>
                    <TextField fullWidth label={t('issuingAuthority')} value={formData.issuingAuthority} onChange={handleInputChange('issuingAuthority')} />
                  </Grid>
                  <Grid size={{ xs: 12, md: 4 }}>
                    <TextField fullWidth type="date" label={t('licenseExpiryDate')} InputLabelProps={{ shrink: true }} value={formData.licenseExpiryDate} onChange={handleInputChange('licenseExpiryDate')} />
                  </Grid>
                </Grid>
              </motion.div>
            )}

            {activeStep === 3 && (
              <motion.div key="step4" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.3 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
                  <Box>
                    <Typography variant="h5" sx={{ fontWeight: 700, mb: 0.5 }}>{t('finalReview')}</Typography>
                    <Typography variant="body2" color="text.secondary">{t('verifyDetails')}</Typography>
                  </Box>
                  <Chip label={`${t('stepOf')} 4 / 4`} size="small" sx={{ fontWeight: 700, color: 'primary.main', bgcolor: 'primary.light', borderRadius: 1 }} />
                </Box>

                <Box sx={{ mb: 4, p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, textTransform: 'uppercase', color: 'text.secondary', mb: 2 }}>{t('personalInformation')}</Typography>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">{t('name')}</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.firstName} {formData.lastName}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">{t('emailLabel')}</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.email}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">{t('phoneLabel')}</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.phone || '—'}</Typography></Grid>
                  </Grid>
                </Box>

                <Box sx={{ mb: 4, p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, textTransform: 'uppercase', color: 'text.secondary', mb: 2 }}>{t('employmentDetails')}</Typography>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">{t('department')}</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{departments?.find(d => d.id === formData.departmentId)?.name || '—'}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">{t('jobTitle')}</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.jobRole}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">{t('baseSalary')}</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>IQD {parseFloat(formData.baseSalary || '0').toLocaleString()}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">{t('employmentType')}</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.employmentType.replace('_', ' ')}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">{t('joiningDate')}</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.joiningDate}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">{t('roleLabel')}</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{roles?.find(r => r.id === formData.roleId)?.name || '—'}</Typography></Grid>
                  </Grid>
                </Box>

                {submitError && (
                  <Alert
                    severity="error"
                    sx={{ mb: 3, borderRadius: 2 }}
                    onClose={() => setSubmitError(null)}
                  >
                    {submitError}
                  </Alert>
                )}

                <Box dir="rtl" sx={{ display: 'flex', mb: 3 }}>
                  <FormControlLabel
                    control={<Checkbox checked={declaration} onChange={(e) => { setDeclaration(e.target.checked); setSubmitError(null); }} />}
                    label={<Typography variant="body2">پشتڕاستی دەکەمەوە کە هەموو زانیارییە پێشکەشکراوەکان دروست و تەواون، وە بەرپرسیارێتی ئەم تۆمارە لە ئەستۆ دەگرم.</Typography>}
                    sx={{ ml: 0, mr: -1 }}
                  />
                </Box>
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>

      <div className="flex justify-between items-center w-full mt-8" dir="rtl">
        <Button onClick={handleBack} disabled={activeStep === 0} startIcon={<ChevronRight size={18} />} variant="outlined" sx={{ px: 3, py: 1.2 }}>
          {t('back')}
        </Button>
        {activeStep < steps.length - 1 ? (
          <Button
            onClick={handleNext}
            endIcon={<ChevronLeft size={18} />}
            variant="contained"
            disabled={activeStep === 1 && (!departments || departments.length === 0)}
            sx={{ px: 3, py: 1.2 }}
          >
            {t('next')}
          </Button>
        ) : (
          <Button
            onClick={handleComplete}
            variant="contained"
            disabled={submitting || !departments || departments.length === 0}
            startIcon={submitting ? <CircularProgress size={18} color="inherit" /> : <Save size={18} />}
            sx={{ px: 4, py: 1.2 }}
          >
            {submitting ? 'Saving...' : t('submit')}
          </Button>
        )}
      </div>
      <BiometricEnrollModal
        open={Boolean(createdForRemoteEnroll)}
        onClose={() => {
          setCreatedForRemoteEnroll(null);
          navigate('/staff');
        }}
        entityType="employee"
        employee={createdForRemoteEnroll}
      />
    </Box>
  );
}
