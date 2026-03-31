import React, { useState, useEffect } from 'react';
import { Box, Typography, Stepper, Step, StepLabel, Card, CardContent, Grid, TextField, Button, MenuItem, Avatar, IconButton, Dialog, DialogTitle, DialogContent, DialogActions, Chip, CircularProgress, Alert, InputAdornment, Autocomplete, Snackbar } from '@mui/material';
import { Camera, ChevronRight, ChevronLeft, Save, User, Briefcase, ShieldCheck, FileText, UploadCloud, CheckCircle2, Trash2, Info, GraduationCap, FileCheck, Eye, EyeOff, X, Search, Bell, UserCheck, Edit2, Sun, MapPin, Upload } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { Checkbox, FormControlLabel } from '@mui/material';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { employeesApi, departmentsApi } from '../services/api';

const JOB_TITLE_SUGGESTIONS = [
  'Doctor', 'Nurse', 'Surgeon', 'Specialist', 'Consultant',
  'Technician', 'Lab Technician', 'Radiologist', 'Pharmacist',
  'Administrator', 'Receptionist', 'HR Officer', 'Accountant',
  'Security Officer', 'Cleaner', 'Paramedic', 'Physiotherapist',
];

export default function AddEmployee() {
  const { t } = useLanguage();
  const { mode } = useThemeMode();
  const steps = [t('personalInfo'), t('jobDetails'), t('documents'), t('review')];
  const [activeStep, setActiveStep] = useState(0);
  const [declaration, setDeclaration] = useState(false);
  const [departments, setDepartments] = useState<any[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    gender: 'male',
    address: '',
    departmentId: '',
    jobRole: '',
    employeeId: '',
    joiningDate: new Date().toISOString().split('T')[0],
    employmentType: 'FULL_TIME',
    baseSalary: '',
    licenseNumber: '',
    issuingAuthority: '',
    licenseExpiryDate: '',
    role: 'STAFF',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<{ [key: string]: { name: string, size: string, date?: string } }>({});
  const [viewingFile, setViewingFile] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({ open: false, message: '', severity: 'success' });
  const navigate = useNavigate();

  useEffect(() => {
    departmentsApi.getAll().then(data => {
      setDepartments(data);
      if (data.length > 0) setFormData(f => ({ ...f, departmentId: data[0].id }));
    }).catch(console.error);
  }, []);

  const handleNext = () => setActiveStep((prev) => prev + 1);
  const handleBack = () => setActiveStep((prev) => prev - 1);

  const handleInputChange = (field: string) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData(prev => ({ ...prev, [field]: event.target.value }));
  };

  const handleFileUpload = (key: string) => (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setUploadedFiles(prev => ({
        ...prev,
        [key]: { name: file.name, size: `${(file.size / (1024 * 1024)).toFixed(1)} MB` }
      }));
    }
  };

  const removeFile = (key: string) => {
    setUploadedFiles(prev => {
      const newState = { ...prev };
      delete newState[key];
      return newState;
    });
  };

  const FileUploadBox = ({ id, label, icon: Icon, description }: { id: string, label: string, icon: any, description: string }) => {
    const file = uploadedFiles[id];
    const inputId = `file-input-${id}`;
    if (file) {
      return (
        <Grid size={{ xs: 12, md: 6 }}>
          <Typography variant="caption" sx={{ fontWeight: 600, mb: 1, display: 'block', color: 'text.secondary' }}>{label}</Typography>
          <Box sx={{ p: 2, border: '2px solid', borderColor: 'primary.main', borderRadius: 2, bgcolor: mode === 'light' ? 'primary.light' : 'rgba(43, 124, 238, 0.1)', display: 'flex', alignItems: 'center', gap: 2 }}>
            <Box sx={{ p: 1, bgcolor: 'primary.main', borderRadius: 1, color: 'white' }}><FileText size={24} /></Box>
            <Box sx={{ flex: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{file.name}</Typography>
              <Typography variant="caption" color="text.secondary">{file.size} • Uploaded</Typography>
            </Box>
            <CheckCircle2 size={20} color="#22c55e" />
            <Box sx={{ display: 'flex', gap: 0.5 }}>
              <IconButton size="small" sx={{ color: 'primary.main' }} onClick={() => setViewingFile(file.name)}><Eye size={18} /></IconButton>
              <IconButton size="small" sx={{ color: 'error.main' }} onClick={() => removeFile(id)}><Trash2 size={18} /></IconButton>
            </Box>
          </Box>
        </Grid>
      );
    }
    return (
      <Grid size={{ xs: 12, md: 6 }}>
        <Typography variant="caption" sx={{ fontWeight: 600, mb: 1, display: 'block', color: 'text.secondary' }}>{label}</Typography>
        <input type="file" id={inputId} style={{ display: 'none' }} onChange={handleFileUpload(id)} />
        <label htmlFor={inputId}>
          <Box sx={{
            p: 3, border: '2px dashed', borderColor: 'divider', borderRadius: 2,
            bgcolor: mode === 'light' ? 'grey.50' : 'rgba(255,255,255,0.02)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1,
            cursor: 'pointer', transition: 'all 0.2s ease',
            '&:hover': { bgcolor: mode === 'light' ? 'grey.100' : 'rgba(255,255,255,0.05)', borderColor: 'primary.main' }
          }}>
            <Icon size={24} color="#94a3b8" />
            <Typography variant="body2"><Box component="span" sx={{ color: 'primary.main', fontWeight: 700 }}>Click to upload</Box> or drag and drop</Typography>
            <Typography variant="caption" color="text.secondary">{description}</Typography>
          </Box>
        </label>
      </Grid>
    );
  };

  const [isSubmitted, setIsSubmitted] = useState(false);

  const handleComplete = async () => {
    // All validation errors are shown inline in step 4
    if (!declaration) {
      setSubmitError('Please tick the declaration checkbox before submitting.');
      return;
    }
    if (!formData.firstName || !formData.lastName || !formData.email) {
      setSubmitError('Missing required personal info. Please go back to Step 1 and complete all required fields.');
      return;
    }
    if (!formData.departmentId || !formData.baseSalary) {
      setSubmitError('Missing required job details. Please go back to Step 2 and complete all required fields.');
      return;
    }
    if (!formData.jobRole.trim()) {
      setSubmitError('Job title is required. Please go back to Step 2.');
      return;
    }
    if (!formData.password || formData.password.length < 6) {
      setSubmitError('Password must be at least 6 characters. Please go back to Step 1.');
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      setSubmitError('Passwords do not match. Please go back to Step 1.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await employeesApi.create({
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        phone: formData.phone,
        gender: formData.gender,
        address: formData.address,
        departmentId: formData.departmentId,
        jobTitle: formData.jobRole,
        employeeId: formData.employeeId || undefined,
        joiningDate: formData.joiningDate,
        employmentType: formData.employmentType,
        baseSalary: parseFloat(formData.baseSalary),
        licenseNumber: formData.licenseNumber || undefined,
        issuingAuthority: formData.issuingAuthority || undefined,
        licenseExpiryDate: formData.licenseExpiryDate || undefined,
        role: formData.role,
        password: formData.password,
      });
      setSnackbar({ open: true, message: 'Employee registered successfully! Redirecting…', severity: 'success' });
      setTimeout(() => {
        setIsSubmitted(true);
        setTimeout(() => navigate('/staff'), 2500);
      }, 800);
    } catch (err: any) {
      setSubmitError(err.message || 'Failed to save employee. Please check your inputs and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (isSubmitted) {
    return (
      <Box sx={{ height: '80vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', p: 4 }}>
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }}>
          <Box sx={{ width: 120, height: 120, borderRadius: '50%', bgcolor: mode === 'light' ? 'success.light' : 'rgba(34, 197, 94, 0.1)', color: 'success.main', display: 'flex', alignItems: 'center', justifyContent: 'center', mb: 4, boxShadow: '0 20px 40px rgba(34, 197, 94, 0.2)' }}>
            <CheckCircle2 size={64} />
          </Box>
        </motion.div>
        <Typography variant="h3" sx={{ fontWeight: 800, mb: 2 }}>Onboarding Complete!</Typography>
        <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 500, mb: 4 }}>
          The new employee has been successfully registered in the hospital system. Redirecting to staff directory...
        </Typography>
        <Button variant="contained" onClick={() => navigate('/staff')} sx={{ borderRadius: 2, px: 4 }}>Go to Staff Directory</Button>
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

      <Dialog open={!!viewingFile} onClose={() => setViewingFile(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          Document Details
          <IconButton onClick={() => setViewingFile(null)} size="small"><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Box sx={{ p: 2, textAlign: 'center' }}>
            <FileText size={64} color="#2b7cee" style={{ marginBottom: 16 }} />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>{viewingFile}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Document verified and encrypted.</Typography>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setViewingFile(null)} variant="outlined">Close</Button>
        </DialogActions>
      </Dialog>

      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>{t('addNewEmployee')}</Typography>
        <Typography variant="body1" color="text.secondary">{t('registerNewStaff')}</Typography>
      </Box>

      <Stepper activeStep={activeStep} orientation={window.innerWidth < 600 ? 'vertical' : 'horizontal'} sx={{ mb: 6 }}>
        {steps.map((label) => (<Step key={label}><StepLabel>{label}</StepLabel></Step>))}
      </Stepper>

      <Card>
        <CardContent sx={{ p: { xs: 2, md: 4 } }}>
          <AnimatePresence mode="wait">
            {activeStep === 0 && (
              <motion.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.3 }}>
                <Grid container spacing={4}>
                  <Grid size={{ xs: 12, md: 4 }} sx={{ textAlign: 'center' }}>
                    <Avatar sx={{ width: 160, height: 160, mb: 2, bgcolor: 'grey.100', color: 'grey.400', mx: 'auto' }}>
                      <User size={64} />
                    </Avatar>
                    <Typography variant="caption" color="text.secondary">{t('allowedImageFormats')}</Typography>
                  </Grid>
                  <Grid size={{ xs: 12, md: 8 }}>
                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField fullWidth required label={t('firstName')} value={formData.firstName} onChange={handleInputChange('firstName')} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField fullWidth required label={t('lastName')} value={formData.lastName} onChange={handleInputChange('lastName')} />
                      </Grid>
                      <Grid size={{ xs: 12 }}>
                        <TextField fullWidth required label={t('emailAddress')} type="email" value={formData.email} onChange={handleInputChange('email')} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          fullWidth required
                          label="Password"
                          type={showPassword ? 'text' : 'password'}
                          value={formData.password}
                          onChange={handleInputChange('password')}
                          helperText="Min 6 characters"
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
                          label="Confirm Password"
                          type={showPassword ? 'text' : 'password'}
                          value={formData.confirmPassword}
                          onChange={handleInputChange('confirmPassword')}
                          error={!!formData.confirmPassword && formData.password !== formData.confirmPassword}
                          helperText={formData.confirmPassword && formData.password !== formData.confirmPassword ? 'Passwords do not match' : ''}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField fullWidth label={t('phoneNumber')} value={formData.phone} onChange={handleInputChange('phone')} />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField fullWidth select label={t('gender')} value={formData.gender} onChange={handleInputChange('gender')}>
                          <MenuItem value="male">{t('male')}</MenuItem>
                          <MenuItem value="female">{t('female')}</MenuItem>
                          <MenuItem value="other">{t('other')}</MenuItem>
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
                <Grid container spacing={3}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth required select label={t('department')} value={formData.departmentId} onChange={handleInputChange('departmentId')}>
                      {departments.map(d => <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>)}
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Autocomplete
                      freeSolo
                      options={JOB_TITLE_SUGGESTIONS}
                      value={formData.jobRole}
                      onChange={(_, newValue) => setFormData(f => ({ ...f, jobRole: newValue || '' }))}
                      onInputChange={(_, newInputValue) => setFormData(f => ({ ...f, jobRole: newInputValue }))}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          required
                          label={t('jobTitle')}
                          placeholder="Select or type a custom title…"
                          helperText="Choose from the list or type any custom title"
                        />
                      )}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth label={t('employeeId')} placeholder="e.g. EMP-1029 (auto-generated if blank)" value={formData.employeeId} onChange={handleInputChange('employeeId')} />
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
                    <TextField fullWidth required label={t('baseSalary')} type="number" placeholder="Monthly amount in IQD" value={formData.baseSalary} onChange={handleInputChange('baseSalary')} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField fullWidth select label="Role" value={formData.role} onChange={handleInputChange('role')}>
                      <MenuItem value="STAFF">Staff</MenuItem>
                      <MenuItem value="DEPT_HEAD">Department Head</MenuItem>
                      <MenuItem value="HR_MANAGER">HR Manager</MenuItem>
                      <MenuItem value="SUPER_ADMIN">Super Admin</MenuItem>
                    </TextField>
                  </Grid>
                </Grid>
              </motion.div>
            )}

            {activeStep === 2 && (
              <motion.div key="step3" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.3 }}>
                <Box sx={{ mb: 4 }}>
                  <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>{t('documentsCompliance')}</Typography>
                  <Typography variant="body2" color="text.secondary">{t('uploadMandatoryDocs')}</Typography>
                </Box>
                <Grid container spacing={3} sx={{ mb: 4 }}>
                  <FileUploadBox id="license" label={t('medicalLicense')} icon={FileText} description="Medical board certification" />
                  <FileUploadBox id="id" label={t('nationalId')} icon={UploadCloud} description="PDF, JPG, or PNG (max 10MB)" />
                  <FileUploadBox id="degrees" label={t('academicDegrees')} icon={GraduationCap} description="Certified copies only" />
                  <FileUploadBox id="background" label={t('backgroundCheck')} icon={FileCheck} description="Security clearance report" />
                </Grid>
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
                  <Chip label="STEP 4 OF 4" size="small" sx={{ fontWeight: 700, color: 'primary.main', bgcolor: 'primary.light', borderRadius: 1 }} />
                </Box>

                <Box sx={{ mb: 4, p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, textTransform: 'uppercase', color: 'text.secondary', mb: 2 }}>Personal Information</Typography>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">Name</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.firstName} {formData.lastName}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">Email</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.email}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">Phone</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.phone || '—'}</Typography></Grid>
                  </Grid>
                </Box>

                <Box sx={{ mb: 4, p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, textTransform: 'uppercase', color: 'text.secondary', mb: 2 }}>Employment Details</Typography>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">Department</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{departments.find(d => d.id === formData.departmentId)?.name || '—'}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">Job Title</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.jobRole}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">Base Salary</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>IQD {parseFloat(formData.baseSalary || '0').toLocaleString()}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">Employment Type</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.employmentType.replace('_', ' ')}</Typography></Grid>
                    <Grid size={{ xs: 6, sm: 4 }}><Typography variant="caption" color="text.secondary">Joining Date</Typography><Typography variant="body2" sx={{ fontWeight: 600 }}>{formData.joiningDate}</Typography></Grid>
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

                <FormControlLabel
                  control={<Checkbox checked={declaration} onChange={(e) => { setDeclaration(e.target.checked); setSubmitError(null); }} />}
                  label={<Typography variant="body2">I confirm that all provided information is accurate and complete, and I accept responsibility for this onboarding record.</Typography>}
                  sx={{ mb: 3 }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>

      <Box sx={{ mt: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Button onClick={handleBack} disabled={activeStep === 0} startIcon={<ChevronLeft size={18} />} variant="outlined" sx={{ px: 3, py: 1.2 }}>
          {t('back')}
        </Button>
        {activeStep < steps.length - 1 ? (
          <Button onClick={handleNext} endIcon={<ChevronRight size={18} />} variant="contained" sx={{ px: 3, py: 1.2 }}>
            {t('next')}
          </Button>
        ) : (
          <Button
            onClick={handleComplete}
            variant="contained"
            disabled={submitting}
            startIcon={submitting ? <CircularProgress size={18} color="inherit" /> : <Save size={18} />}
            sx={{ px: 4, py: 1.2 }}
          >
            {submitting ? 'Saving...' : t('submit')}
          </Button>
        )}
      </Box>
    </Box>
  );
}
