import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Box,
  Typography,
  Grid,
  Switch,
  FormControlLabel,
  Button,
  TextField,
  Chip,
  Divider,
  CircularProgress,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Checkbox,
} from '@mui/material';
import {
  Bot,
  Bell,
  Zap,
  Settings,
  Save,
  Clock,
} from 'lucide-react';
import { motion } from 'motion/react';
import { attendanceApi, departmentsApi } from '../services/api';
import { toast } from 'sonner';

const DEFAULT_SETTINGS = {
  autoCheckOut: true,
  autoCheckOutHours: 1,
  overtimeRules: true,
  overtimeThresholdHours: 8,
  lateGracePeriod: 15,
  graceMode: 'CLIFF' as 'CLIFF' | 'EXCESS_ONLY',
  lateNotifications: true,
  lateAlertMinutes: 30,
  enableMissedPunchAlert: false,
  hrAbsenceAlerts: true,
  absentAlertDays: 3,
  biometricSync: true,
  lateDeductionsEnabled: true,
  earlyLeavePenaltiesEnabled: true,
  fridayRestDayExclusion: true,
  allowedBreakMinutes: 60,
  deductExcessBreakOnly: false,
  payrollCycleMode: 'CALENDAR' as 'CALENDAR' | 'CUSTOM',
  payrollCycleStartDay: 1,
  payrollCycleEndDay: 31,
  multiPunchMode: 'FIRST_LAST_WITH_BREAKS' as 'FIRST_LAST_WITH_BREAKS' | 'FIRST_LAST_ONLY',
  missingCheckoutPolicy: 'AUTO_CLOSE_NO_PENALTY' as 'AUTO_CLOSE_NO_PENALTY' | 'HALF_DAY_DEDUCT' | 'FLAG_FOR_HR',
  overtimeMode: 'APPROVAL_ONLY' as 'APPROVAL_ONLY' | 'AUTO_FROM_PUNCH',
};

type AutomationSettings = typeof DEFAULT_SETTINGS;

export default function AttendanceAutomation() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<AutomationSettings>({ ...DEFAULT_SETTINGS });
  const [departments, setDepartments] = useState<any[]>([]);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>('');
  const [applyToAll, setApplyToAll] = useState(false);

  const settingsRef = useRef(settings);
  const deptRef = useRef(selectedDepartmentId);
  const applyAllRef = useRef(applyToAll);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  settingsRef.current = settings;
  deptRef.current = selectedDepartmentId;
  applyAllRef.current = applyToAll;

  const persist = useCallback(async (next: AutomationSettings, opts?: { silent?: boolean }) => {
    const departmentId = deptRef.current;
    if (!departmentId) return false;
    setSaving(true);
    try {
      await attendanceApi.updateAutomationSettings({
        ...next,
        departmentId,
        applyToAll: applyAllRef.current,
      });
      toast.success(opts?.silent
        ? 'ڕێساکە نوێکرایەوە'
        : (applyAllRef.current ? 'ڕێساکان بۆ هەموو بەشەکان پاشەکەوت کران' : 'ڕێکخستنەکان پاشەکەوت کران'));
      return true;
    } catch {
      toast.error('پاشەکەوتکردن سەرکەوتوو نەبوو');
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  useEffect(() => {
    departmentsApi.getAll()
      .then((list) => {
        const depts = Array.isArray(list) ? list : [];
        setDepartments(depts);
        if (depts.length > 0) setSelectedDepartmentId(depts[0].id);
      })
      .catch(() => toast.error('Failed to load departments'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedDepartmentId) return;
    setLoading(true);
    attendanceApi.getAutomationSettings(selectedDepartmentId)
      .then(data => {
        setSettings({ ...DEFAULT_SETTINGS, ...(data || {}) });
      })
      .catch(() => toast.error('Failed to load settings'))
      .finally(() => setLoading(false));
  }, [selectedDepartmentId]);

  const handleSave = () => persist(settingsRef.current);

  const handleChange = (field: keyof AutomationSettings, value: any, immediate = false) => {
    setSettings(prev => {
      const next = { ...prev, [field]: value };
    if (debounceRef.current) clearTimeout(debounceRef.current);
      if (immediate || typeof value === 'boolean' || (typeof value === 'string' && field !== 'lateGracePeriod')) {
        void persist(next, { silent: true });
      } else {
        debounceRef.current = setTimeout(() => {
          void persist(next, { silent: true });
        }, 500);
      }
      return next;
    });
  };

  const containerVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5, staggerChildren: 0.1 } }
  };

  const itemVariants = {
    hidden: { opacity: 0, x: -20 },
    visible: { opacity: 1, x: 0 }
  };

  if (loading && !selectedDepartmentId) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '50vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }} dir="rtl">
      <Box sx={{ mb: 4, display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'space-between', alignItems: 'center' }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, mb: 1, display: 'flex', alignItems: 'center', gap: 1.5, color: '#1e293b' }}>
            <Bot size={32} className="text-blue-600" />
            ئۆتۆماتیکی ئامادەبوون
          </Typography>
          <Typography variant="body1" sx={{ color: '#64748b' }}>
            ڕێکخستنی یاساکانی ئامادەبوون و ئاگادارکردنەوەکان بۆ بەشەکان
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <FormControl size="small" sx={{ minWidth: 200, bgcolor: 'white' }}>
            <InputLabel>بەش دیاری بکە</InputLabel>
            <Select
              value={selectedDepartmentId}
              label="بەش دیاری بکە"
              onChange={(e) => setSelectedDepartmentId(e.target.value)}
            >
              {departments.map((dept) => (
                <MenuItem key={dept.id} value={dept.id}>
                  {dept.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControlLabel
            control={
              <Checkbox
                checked={applyToAll}
                onChange={(e) => setApplyToAll(e.target.checked)}
                size="small"
              />
            }
            label={<Typography variant="body2" sx={{ fontWeight: 600 }}>جێبەجێکردن بۆ هەموو بەشەکان</Typography>}
          />
          <Button
            variant="contained"
            startIcon={saving ? <CircularProgress size={20} color="inherit" /> : <Save size={20} />}
            onClick={handleSave}
            disabled={saving || !selectedDepartmentId}
            sx={{
              bgcolor: '#2563eb',
              '&:hover': { bgcolor: '#1d4ed8' },
              px: 3,
              py: 1.5,
              borderRadius: 2,
              fontWeight: 600,
              boxShadow: '0 4px 6px -1px rgb(37 99 235 / 0.2)'
            }}
          >
            {saving ? 'پاشەکەوتکردن...' : 'پاشەکەوتکردنی ڕێکخستنەکان'}
          </Button>
        </Box>
      </Box>

      {!selectedDepartmentId ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '40vh', bgcolor: 'white', borderRadius: 4, border: '1px dashed #cbd5e1' }}>
          <Settings size={48} className="text-gray-300 mb-4" />
          <Typography variant="h6" sx={{ color: '#64748b', fontWeight: 600 }}>تکایە بەشێک دیاری بکە</Typography>
          <Typography variant="body2" sx={{ color: '#94a3b8' }}>بۆ ڕێکخستنی یاساکانی ئۆتۆماتیکی پێویستە سەرەتا بەشێک هەڵبژێریت</Typography>
        </Box>
      ) : (
        <motion.div variants={containerVariants} initial="hidden" animate="visible">
        <Grid container spacing={3}>
          <Grid size={{ xs: 12 }}>
            <div className="bg-blue-50 text-blue-700 rounded-2xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-blue-100">
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>ئۆتۆماتیکی ئامادەبوون چالاکە</Typography>
                <Typography variant="body2" sx={{ opacity: 0.8 }}>
                  گۆڕانکارییەکان ڕاستەوخۆ پاشەکەوت دەبن و لە چێک-ئێن و مووچەدا جێبەجێ دەکرێن.
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Chip
                  icon={<Zap size={14} fill="currentColor" />}
                  label={saving ? 'پاشەکەوتکردن...' : 'چالاکە'}
                  sx={{ bgcolor: 'rgba(37,99,235,0.1)', color: '#1d4ed8', fontWeight: 700 }}
                />
              </Box>
            </div>
          </Grid>

          <Grid size={{ xs: 12 }}>
            <motion.div variants={itemVariants}>
              <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 p-6 mb-6">
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 4 }}>
                  <Box sx={{ p: 1, bgcolor: '#f0fdf4', borderRadius: 2, color: '#16a34a' }}>
                    <Settings size={20} />
                  </Box>
                  <Typography variant="h6" sx={{ fontWeight: 700, color: '#334155' }}>یاسای ئۆتۆماتیکی</Typography>
                </Box>

                <Grid container spacing={3}>
                  {/* Payroll Cycle Mode */}
                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ p: 2.5, border: '1px solid #dbeafe', borderRadius: 3, bgcolor: '#f8fbff', display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
                        <Box>
                          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#1e293b' }}>سووڕی مووچە (Payroll Cycle)</Typography>
                          <Typography variant="caption" sx={{ color: '#64748b' }}>
                            دیاریکردنی ماوەی هەژمارکردنی ئامادەبوون، مۆڵەت، بۆنەس و مووچە بۆ هەموو بەشەکان.
                          </Typography>
                        </Box>
                        <Chip
                          label={
                            settings.payrollCycleMode === 'CUSTOM'
                              ? `${settings.payrollCycleStartDay} تا ${settings.payrollCycleEndDay}`
                              : 'مانگی ڕۆژژمێری (١–٣٠/٣١)'
                          }
                          sx={{ bgcolor: '#dbeafe', color: '#1d4ed8', fontWeight: 700 }}
                          size="small"
                        />
                      </Box>
                      <Grid container spacing={2}>
                        <Grid size={{ xs: 12, sm: settings.payrollCycleMode === 'CUSTOM' ? 6 : 12 }}>
                          <FormControl fullWidth size="small" sx={{ bgcolor: 'white' }}>
                            <InputLabel>شێوازی سووڕی مووچە</InputLabel>
                            <Select
                              value={settings.payrollCycleMode}
                              label="شێوازی سووڕی مووچە"
                              disabled={saving}
                              onChange={(e) => {
                                const mode = e.target.value as 'CALENDAR' | 'CUSTOM';
                                setSettings((prev) => {
                                  const next = {
                                    ...prev,
                                    payrollCycleMode: mode,
                                    payrollCycleStartDay: mode === 'CUSTOM' ? (prev.payrollCycleStartDay === 1 ? 26 : prev.payrollCycleStartDay) : 1,
                                    payrollCycleEndDay: mode === 'CUSTOM' ? (prev.payrollCycleEndDay === 31 ? 25 : prev.payrollCycleEndDay) : 31,
                                  };
                                  void persist(next, { silent: true });
                                  return next;
                                });
                              }}
                            >
                              <MenuItem value="CALENDAR">مانگی ڕۆژژمێری (ڕۆژی ١ تا کۆتا ڕۆژی مانگ)</MenuItem>
                              <MenuItem value="CUSTOM">سووڕی تایبەت (بۆ نموونە ٢٦ی مانگی پێشوو تا ٢٥ی ئێستا)</MenuItem>
                            </Select>
                          </FormControl>
                        </Grid>
                        {settings.payrollCycleMode === 'CUSTOM' && (
                          <>
                            <Grid size={{ xs: 6, sm: 3 }}>
                              <TextField
                                type="number"
                                size="small"
                                fullWidth
                                label="ڕۆژی دەستپێک"
                                value={settings.payrollCycleStartDay}
                                disabled={saving}
                                onChange={(e) => {
                                  const n = parseInt(e.target.value, 10);
                                  handleChange('payrollCycleStartDay', Number.isFinite(n) ? Math.min(28, Math.max(1, n)) : 26);
                                }}
                                InputProps={{ inputProps: { min: 1, max: 28 } }}
                                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                              />
                            </Grid>
                            <Grid size={{ xs: 6, sm: 3 }}>
                              <TextField
                                type="number"
                                size="small"
                                fullWidth
                                label="ڕۆژی کۆتایی"
                                value={settings.payrollCycleEndDay}
                                disabled={saving}
                                onChange={(e) => {
                                  const n = parseInt(e.target.value, 10);
                                  handleChange('payrollCycleEndDay', Number.isFinite(n) ? Math.min(31, Math.max(1, n)) : 25);
                                }}
                                InputProps={{ inputProps: { min: 1, max: 31 } }}
                                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                              />
                            </Grid>
                          </>
                        )}
                      </Grid>
                    </Box>
                  </Grid>

                  {/* Grace Period + Mode */}
                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ p: 2.5, border: '1px solid #e0e7ff', borderRadius: 3, bgcolor: '#eef2ff' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                          <Clock size={18} className="text-indigo-600" />
                          <Box>
                            <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#1e293b' }}>ماوەی لێخۆشبوون (Grace Period)</Typography>
                            <Typography variant="caption" sx={{ color: '#64748b' }}>
                              بۆ چێک-ئێن و چێک-ئاوت. خولەکەکان لەم ماوەیەدا درەنگ/زوو ڕۆشتن حیساب ناکرێن.
                            </Typography>
                          </Box>
                        </Box>
                        <Chip label={`${settings.lateGracePeriod} خولەک`} sx={{ bgcolor: '#e0e7ff', color: '#4f46e5', fontWeight: 700 }} size="small" />
                      </Box>
                      <Grid container spacing={2}>
                        <Grid size={{ xs: 12, sm: 5 }}>
                          <TextField
                            type="number"
                            size="small"
                            fullWidth
                            label="ژمارەی خولەکی لێخۆشبوون"
                            value={settings.lateGracePeriod}
                            disabled={saving}
                            onChange={(e) => {
                              const n = parseInt(e.target.value, 10);
                              handleChange('lateGracePeriod', Number.isFinite(n) ? Math.min(180, Math.max(0, n)) : 0);
                            }}
                            InputProps={{ inputProps: { min: 0, max: 180 } }}
                            helperText="٠–١٨٠ خولەک"
                            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                          />
                        </Grid>
                        <Grid size={{ xs: 12, sm: 7 }}>
                          <FormControl fullWidth size="small" sx={{ bgcolor: 'white' }}>
                            <InputLabel>شێوازی بڕین دوای تێپەڕاندنی لێخۆشبوون</InputLabel>
                            <Select
                              value={settings.graceMode}
                              label="شێوازی بڕین دوای تێپەڕاندنی لێخۆشبوون"
                              disabled={saving}
                              onChange={(e) => handleChange('graceMode', e.target.value as 'CLIFF' | 'EXCESS_ONLY', true)}
                            >
                              <MenuItem value="CLIFF">هەموو خولەکەکانی دواکەوتن ببڕە (CLIFF)</MenuItem>
                              <MenuItem value="EXCESS_ONLY">تەنها خولەکە زیادەکان ببڕە (دواکەوتن − لێخۆشبوون)</MenuItem>
                            </Select>
                          </FormControl>
                        </Grid>
                      </Grid>
                    </Box>
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ p: 2.5, border: '1px solid #f1f5f9', borderRadius: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: '#fafafa' }}>
                      <Box>
                        <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#1e293b' }}>بڕینی ئۆتۆماتیکی بۆ گەیشتنی درەنگ</Typography>
                        <Typography variant="caption" sx={{ color: '#64748b' }}>خولەکەکانی دوای ماوەی لێبوردن لە مووچەدا دەبڕدرێن.</Typography>
                      </Box>
                      <Switch
                        disabled={saving}
                        checked={settings.lateDeductionsEnabled}
                        onChange={(e) => handleChange('lateDeductionsEnabled', e.target.checked, true)}
                      />
                    </Box>
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ p: 2.5, border: '1px solid #f1f5f9', borderRadius: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: '#fafafa' }}>
                      <Box>
                        <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#1e293b' }}>بڕینی ئۆتۆماتیکی بۆ زوو ڕۆشتن</Typography>
                        <Typography variant="caption" sx={{ color: '#64748b' }}>خولەکەکانی پێش کۆتایی شیفت (دوای لێبوردن) لە مووچەدا دەبڕدرێن.</Typography>
                      </Box>
                      <Switch
                        disabled={saving}
                        checked={settings.earlyLeavePenaltiesEnabled}
                        onChange={(e) => handleChange('earlyLeavePenaltiesEnabled', e.target.checked, true)}
                      />
                    </Box>
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ p: 2.5, border: '1px solid #f1f5f9', borderRadius: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: '#fafafa' }}>
                      <Box>
                        <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#1e293b' }}>پشووی هەینی (جومعە)</Typography>
                        <Typography variant="caption" sx={{ color: '#64748b' }}>هەینی لە ڕۆژانی دەوام دەردەهێنرێت، مەگەر شیفتی زیادەکات دیاری کرابێت.</Typography>
                      </Box>
                      <Switch
                        disabled={saving}
                        checked={settings.fridayRestDayExclusion}
                        onChange={(e) => handleChange('fridayRestDayExclusion', e.target.checked, true)}
                      />
                    </Box>
                  </Grid>

                  {/* Missing Checkout Policy & Auto Checkout */}
                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ p: 2.5, border: '1px solid #f1f5f9', borderRadius: 3, display: 'flex', flexDirection: 'column', gap: 2, bgcolor: '#fafafa' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                        <Box>
                          <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#1e293b' }}>سیاسەتی لەبیرچوونی پەنجەمۆری دەرچوون</Typography>
                          <Typography variant="caption" sx={{ color: '#64748b' }}>
                            دوای {settings.autoCheckOutHours} کاتژمێر لە تەواوبوونی شفت، چی بکرێت ئەگەر پەنجەمۆری دەرچوون تۆمار نەکرابێت؟
                          </Typography>
                        </Box>
                        <Switch disabled={saving} checked={settings.autoCheckOut} onChange={(e) => handleChange('autoCheckOut', e.target.checked, true)} />
                      </Box>
                      <Grid container spacing={2} alignItems="center">
                        <Grid size={{ xs: 12, sm: 8 }}>
                          <FormControl fullWidth size="small" sx={{ bgcolor: 'white' }}>
                            <InputLabel>سیاسەتی دەرچوونی لەبیرکراو</InputLabel>
                            <Select
                              value={settings.missingCheckoutPolicy}
                              label="سیاسەتی دەرچوونی لەبیرکراو"
                              disabled={saving}
                              onChange={(e) => handleChange('missingCheckoutPolicy', e.target.value, true)}
                            >
                              <MenuItem value="AUTO_CLOSE_NO_PENALTY">داخستنی خۆکار لە کۆتایی شفت (بێ لێبڕین)</MenuItem>
                              <MenuItem value="HALF_DAY_DEDUCT">داخستنی خۆکار + لێبڕینی نیو ڕۆژ</MenuItem>
                              <MenuItem value="FLAG_FOR_HR">نیشانەکردن بۆ پێداچوونەوەی HR (بێ داخستنی خۆکار)</MenuItem>
                            </Select>
                          </FormControl>
                        </Grid>
                        <Grid size={{ xs: 12, sm: 4 }}>
                          <TextField
                            type="number"
                            size="small"
                            fullWidth
                            label="دوای چەند کاتژمێر"
                            value={settings.autoCheckOutHours}
                            disabled={saving || !settings.autoCheckOut}
                            onChange={(e) => handleChange('autoCheckOutHours', parseInt(e.target.value, 10) || 1)}
                            sx={{ bgcolor: 'white' }}
                            InputProps={{ inputProps: { min: 1, max: 24 } }}
                          />
                        </Grid>
                      </Grid>
                    </Box>
                  </Grid>

                  {/* Overtime Policy */}
                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ p: 2.5, border: '1px solid #f1f5f9', borderRadius: 3, display: 'flex', flexDirection: 'column', gap: 2, bgcolor: '#fafafa' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                        <Box>
                          <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#1e293b' }}>سیاسەتی زیادەکاری (Overtime)</Typography>
                          <Typography variant="caption" sx={{ color: '#64748b' }}>
                            دیاریکردنی ئەوەی زیادەکاری تەنها بە پەسەندکردنی HR بێت یان بە خۆکار لە پەنجەمۆرەکانەوە هەژمار بکرێت.
                          </Typography>
                        </Box>
                        <Switch disabled={saving} checked={settings.overtimeRules} onChange={(e) => handleChange('overtimeRules', e.target.checked, true)} />
                      </Box>
                      <Grid container spacing={2} alignItems="center">
                        <Grid size={{ xs: 12, sm: 8 }}>
                          <FormControl fullWidth size="small" sx={{ bgcolor: 'white' }}>
                            <InputLabel>شێوازی زیادەکاری</InputLabel>
                            <Select
                              value={settings.overtimeMode}
                              label="شێوازی زیادەکاری"
                              disabled={saving}
                              onChange={(e) => handleChange('overtimeMode', e.target.value, true)}
                            >
                              <MenuItem value="APPROVAL_ONLY">تەنها پەسەندکراوی HR (ئۆتۆماتیکی ناچالاکە)</MenuItem>
                              <MenuItem value="AUTO_FROM_PUNCH">هەژمارکردنی خۆکار لە پەنجەمۆرەکانەوە</MenuItem>
                            </Select>
                          </FormControl>
                        </Grid>
                        <Grid size={{ xs: 12, sm: 4 }}>
                          <TextField
                            type="number"
                            size="small"
                            fullWidth
                            label="سنووری کاتژمێر/ڕۆژ"
                            value={settings.overtimeThresholdHours}
                            disabled={saving || !settings.overtimeRules || settings.overtimeMode !== 'AUTO_FROM_PUNCH'}
                            onChange={(e) => handleChange('overtimeThresholdHours', parseInt(e.target.value, 10) || 8)}
                            sx={{ bgcolor: 'white' }}
                            InputProps={{ inputProps: { min: 1, max: 24 } }}
                          />
                        </Grid>
                      </Grid>
                    </Box>
                  </Grid>

                  {/* Multi-Punch & Break Allowance */}
                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ p: 2.5, border: '1px solid #d1fae5', borderRadius: 3, display: 'flex', flexDirection: 'column', gap: 2, bgcolor: '#f0fdf4' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
                        <Box>
                          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#1e293b' }}>
                            پەنجەمۆری چەندجارە و پشوو (Break / Rest)
                          </Typography>
                          <Typography variant="caption" sx={{ color: '#64748b' }}>
                            پشتگیری ٢، ٤، ٦+ پەنجەمۆر لە ڕۆژێکدا: یەکەم پەنجەمۆر = هاتن، کۆتا = دەرچوون، جووتەکانی ناوەڕاست = پشوو. تەنها زیادەی سەرووی {settings.allowedBreakMinutes} خولەک دەبێتە لێبڕین.
                          </Typography>
                        </Box>
                        <Chip
                          label={`${settings.allowedBreakMinutes} خولەک ڕێگەپێدراو`}
                          sx={{ bgcolor: '#dcfce7', color: '#15803d', fontWeight: 700 }}
                          size="small"
                        />
                      </Box>
                      <Grid container spacing={2} alignItems="center">
                        <Grid size={{ xs: 12, sm: 7 }}>
                          <FormControl fullWidth size="small" sx={{ bgcolor: 'white' }}>
                            <InputLabel>شێوازی پەنجەمۆری چەندجارە</InputLabel>
                            <Select
                              value={settings.multiPunchMode}
                              label="شێوازی پەنجەمۆری چەندجارە"
                              disabled={saving}
                              onChange={(e) => handleChange('multiPunchMode', e.target.value, true)}
                            >
                              <MenuItem value="FIRST_LAST_WITH_BREAKS">یەکەم و کۆتا + هەژمارکردنی پشووی ناوەڕاست (٢، ٤، ٦+)</MenuItem>
                              <MenuItem value="FIRST_LAST_ONLY">تەنها یەکەم و کۆتا (بێ هەژمارکردنی پشوو)</MenuItem>
                            </Select>
                          </FormControl>
                        </Grid>
                        <Grid size={{ xs: 12, sm: 5 }}>
                          <TextField
                            type="number"
                            size="small"
                            fullWidth
                            label="کاتی پشووی ڕێگەپێدراو (خولەک)"
                            value={settings.allowedBreakMinutes}
                            disabled={saving}
                            onChange={(e) => {
                              const n = parseInt(e.target.value, 10);
                              handleChange('allowedBreakMinutes', Number.isFinite(n) ? Math.min(240, Math.max(0, n)) : 60);
                            }}
                            InputProps={{ inputProps: { min: 0, max: 240 } }}
                            helperText="نموونە: ٦٠ خولەک (٠–٢٤٠)"
                            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                          />
                        </Grid>
                      </Grid>
                    </Box>
                  </Grid>
                </Grid>
              </div>

              <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 p-6">
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 4 }}>
                  <Box sx={{ p: 1, bgcolor: '#fef3c7', borderRadius: 2, color: '#d97706' }}>
                    <Bell size={20} />
                  </Box>
                  <Typography variant="h6" sx={{ fontWeight: 700, color: '#334155' }}>ئاگادارکردنەوەی زیرەک</Typography>
                </Box>

                <Grid container spacing={2}>
                   <Grid size={{ xs: 12 }}>
                    <Box sx={{ border: '1px solid #f1f5f9', borderRadius: 2, p: 1, bgcolor: '#fafafa' }}>
                      <FormControlLabel
                        sx={{ m: 0, width: '100%', display: 'flex', justifyContent: 'space-between', p: 0.5, '&:hover': { bgcolor: '#f8fafc', borderRadius: 2 } }}
                        labelPlacement="start"
                        control={<Switch disabled={saving} checked={settings.lateNotifications} onChange={(e) => handleChange('lateNotifications', e.target.checked, true)} />}
                        label={<Typography variant="body2" sx={{ fontWeight: 500, color: '#1e293b' }}>ئاگادارکردنی بەڕێوەبەر لە گەیشتنی درەنگ (&gt;{settings.lateAlertMinutes} خولەک)</Typography>}
                      />
                      {settings.lateNotifications && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, pl: 2, pb: 1, pt: 1 }}>
                          <Typography variant="body2" sx={{ color: '#475569' }}>خولەکەکان:</Typography>
                          <TextField
                            type="number"
                            size="small"
                            value={settings.lateAlertMinutes}
                            onChange={(e) => handleChange('lateAlertMinutes', parseInt(e.target.value, 10) || 0)}
                            sx={{ width: 100, bgcolor: 'white' }}
                            InputProps={{ inputProps: { min: 1 } }}
                          />
                        </Box>
                      )}
                    </Box>
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ border: '1px solid #f1f5f9', borderRadius: 2, p: 1, bgcolor: '#fafafa' }}>
                      <FormControlLabel
                        sx={{ m: 0, width: '100%', display: 'flex', justifyContent: 'space-between', p: 0.5, '&:hover': { bgcolor: '#f8fafc', borderRadius: 2 } }}
                        labelPlacement="start"
                        control={<Switch disabled={saving} checked={settings.enableMissedPunchAlert} onChange={(e) => handleChange('enableMissedPunchAlert', e.target.checked, true)} />}
                        label={<Typography variant="body2" sx={{ fontWeight: 500, color: '#1e293b' }}>ئاگادارکردنەوەی ستاف لە کاتی بیرچوونی پەنجەمۆری دەرچوون</Typography>}
                      />
                    </Box>
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ border: '1px solid #f1f5f9', borderRadius: 2, p: 1, bgcolor: '#fafafa' }}>
                      <FormControlLabel
                        sx={{ m: 0, width: '100%', display: 'flex', justifyContent: 'space-between', p: 0.5, '&:hover': { bgcolor: '#f8fafc', borderRadius: 2 } }}
                        labelPlacement="start"
                        control={<Switch disabled={saving} checked={settings.hrAbsenceAlerts} onChange={(e) => handleChange('hrAbsenceAlerts', e.target.checked, true)} />}
                        label={<Typography variant="body2" sx={{ fontWeight: 500, color: '#1e293b' }}>ئاگادارکردنی HR لە نەهاتنی بەردەوام ({settings.absentAlertDays} ڕۆژ)</Typography>}
                      />
                      {settings.hrAbsenceAlerts && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, pl: 2, pb: 1, pt: 1 }}>
                          <Typography variant="body2" sx={{ color: '#475569' }}>ڕۆژەکان:</Typography>
                          <TextField
                            type="number"
                            size="small"
                            value={settings.absentAlertDays}
                            onChange={(e) => handleChange('absentAlertDays', parseInt(e.target.value, 10) || 0)}
                            sx={{ width: 100, bgcolor: 'white' }}
                            InputProps={{ inputProps: { min: 1 } }}
                          />
                        </Box>
                      )}
                    </Box>
                  </Grid>
                </Grid>
              </div>
            </motion.div>
          </Grid>
        </Grid>
      </motion.div>
      )}
    </Box>
  );
}
