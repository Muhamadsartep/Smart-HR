import React, { useState, useEffect } from 'react';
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
  InputLabel
} from '@mui/material';
import { 
  Bot, 
  Clock, 
  Bell, 
  Zap, 
  Settings, 
  Save, 
  AlertTriangle,
  CheckCircle2,
  Smartphone
} from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../contexts/LanguageContext';
import { attendanceApi, departmentsApi } from '../services/api';
import { toast } from 'sonner';

export default function AttendanceAutomation() {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  
  const [settings, setSettings] = useState({
    autoCheckOut: true,
    autoCheckOutHours: 12,
    overtimeRules: true,
    overtimeThresholdHours: 8,
    lateGracePeriod: 15,
    lateNotifications: true,
    lateAlertMinutes: 30,
    enableMissedPunchAlert: false,
    hrAbsenceAlerts: true,
    absentAlertDays: 3,
    biometricSync: true
  });

  const [departments, setDepartments] = useState<any[]>([]);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>('');

  useEffect(() => {
    departmentsApi.getAll()
      .then(setDepartments)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedDepartmentId) return;
    
    setLoading(true);
    attendanceApi.getAutomationSettings(selectedDepartmentId)
      .then(data => {
        if (data && Object.keys(data).length > 0) {
          setSettings(prev => ({ ...prev, ...data }));
        } else {
          // Reset to defaults
          setSettings({
            autoCheckOut: true,
            autoCheckOutHours: 12,
            overtimeRules: true,
            overtimeThresholdHours: 8,
            lateGracePeriod: 15,
            lateNotifications: true,
            lateAlertMinutes: 30,
            enableMissedPunchAlert: false,
            hrAbsenceAlerts: true,
            absentAlertDays: 3,
            biometricSync: true
          });
        }
      })
      .catch(() => toast.error('Failed to load settings'))
      .finally(() => setLoading(false));
  }, [selectedDepartmentId]);

  const handleSave = async () => {
    if (!selectedDepartmentId) return;
    setSaving(true);
    try {
      await attendanceApi.updateAutomationSettings({ ...settings, departmentId: selectedDepartmentId });
      toast.success('Settings saved successfully');
    } catch (err) {
      toast.error('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (field: string, value: any) => {
    setSettings(prev => ({ ...prev, [field]: value }));
  };

  const containerVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5, staggerChildren: 0.1 } }
  };

  const itemVariants = {
    hidden: { opacity: 0, x: -20 },
    visible: { opacity: 1, x: 0 }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '50vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }} dir="rtl">
      {/* Header */}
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
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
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
          {/* Status Overview */}
          <Grid size={{ xs: 12 }}>
            <div className="bg-blue-50 text-blue-700 rounded-2xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-blue-100">
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>ئۆتۆماتیکی ئامادەبوون چالاکە</Typography>
                <Typography variant="body2" sx={{ opacity: 0.8 }}>سیستەم ئێستا چالاکە و یاسایەکان جێبەجێ دەکات.</Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Chip 
                  icon={<Zap size={14} fill="currentColor" />} 
                  label="چالاکە" 
                  sx={{ bgcolor: 'rgba(37,99,235,0.1)', color: '#1d4ed8', fontWeight: 700 }} 
                />
              </Box>
            </div>
          </Grid>

          {/* Rules Configuration */}
          <Grid size={{ xs: 12 }}>
            <motion.div variants={itemVariants}>
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 mb-6">
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 4 }}>
                  <Box sx={{ p: 1, bgcolor: '#f0fdf4', borderRadius: 2, color: '#16a34a' }}>
                    <Settings size={20} />
                  </Box>
                  <Typography variant="h6" sx={{ fontWeight: 700, color: '#334155' }}>یاسای ئۆتۆماتیکی</Typography>
                </Box>

                <Grid container spacing={3}>
                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ p: 2.5, border: '1px solid #f1f5f9', borderRadius: 3, display: 'flex', flexDirection: 'column', gap: 2, bgcolor: '#fafafa' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Box>
                          <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#1e293b' }}>کۆتایی ئۆتۆماتیکی</Typography>
                          <Typography variant="caption" sx={{ color: '#64748b' }}>دوای {settings.autoCheckOutHours} کاتژمێر بێکاری، بە ئۆتۆماتیکی کۆتایی دەوام تۆمار دەکرێت.</Typography>
                        </Box>
                        <Switch disabled={saving} checked={settings.autoCheckOut} onChange={(e) => handleChange('autoCheckOut', e.target.checked)} />
                      </Box>
                      {settings.autoCheckOut && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, pl: 1 }}>
                          <Typography variant="body2" sx={{ color: '#475569' }}>ژمارەی کاتژمێرەکان:</Typography>
                          <TextField 
                            type="number"
                            size="small"
                            value={settings.autoCheckOutHours}
                            onChange={(e) => handleChange('autoCheckOutHours', parseInt(e.target.value) || 0)}
                            sx={{ width: 100, bgcolor: 'white' }}
                            InputProps={{ inputProps: { min: 1, max: 24 } }}
                          />
                        </Box>
                      )}
                    </Box>
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ p: 2.5, border: '1px solid #f1f5f9', borderRadius: 3, display: 'flex', flexDirection: 'column', gap: 2, bgcolor: '#fafafa' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Box>
                          <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#1e293b' }}>هەژمارکردنی کاتی زیادە</Typography>
                          <Typography variant="caption" sx={{ color: '#64748b' }}>بە ئۆتۆماتیکی کاتی زیادە کە لە {settings.overtimeThresholdHours} کاتژمێر/ڕۆژ تێپەڕێت هەژمار دەکرێت.</Typography>
                        </Box>
                        <Switch disabled={saving} checked={settings.overtimeRules} onChange={(e) => handleChange('overtimeRules', e.target.checked)} />
                      </Box>
                      {settings.overtimeRules && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, pl: 1 }}>
                          <Typography variant="body2" sx={{ color: '#475569' }}>سنووری کاتژمێرەکان:</Typography>
                          <TextField 
                            type="number"
                            size="small"
                            value={settings.overtimeThresholdHours}
                            onChange={(e) => handleChange('overtimeThresholdHours', parseInt(e.target.value) || 0)}
                            sx={{ width: 100, bgcolor: 'white' }}
                            InputProps={{ inputProps: { min: 1, max: 24 } }}
                          />
                        </Box>
                      )}
                    </Box>
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ p: 2.5, border: '1px solid #f1f5f9', borderRadius: 3, bgcolor: '#fafafa' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                        <Box>
                          <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#1e293b' }}>ماوەی لێبوردن بۆ گەیشتنی درەنگ</Typography>
                          <Typography variant="caption" sx={{ color: '#64748b' }}>ماوەی ڕێگەپێدراو پێش ئەوەی وەک 'درەنگ' تۆمار بکرێت.</Typography>
                        </Box>
                        <Chip label={`${settings.lateGracePeriod} خولەک`} sx={{ bgcolor: '#e0e7ff', color: '#4f46e5', fontWeight: 600 }} size="small" />
                      </Box>
                      <Divider sx={{ mb: 2, borderColor: '#e2e8f0' }} />
                      <Grid container spacing={2} alignItems="center">
                        <Grid size={{ xs: 8 }}>
                          <Typography variant="body2" sx={{ color: '#475569', fontWeight: 500 }}>ماوەی لێبوردن (خولەک)</Typography>
                        </Grid>
                        <Grid size={{ xs: 4 }}>
                          <TextField 
                            type="number" size="small" fullWidth 
                            value={settings.lateGracePeriod} 
                            disabled={saving}
                            onChange={(e) => handleChange('lateGracePeriod', Number(e.target.value))}
                            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                          />
                        </Grid>
                      </Grid>
                    </Box>
                  </Grid>
                </Grid>
              </div>

              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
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
                        control={<Switch disabled={saving} checked={settings.lateNotifications} onChange={(e) => handleChange('lateNotifications', e.target.checked)} />} 
                        label={<Typography variant="body2" sx={{ fontWeight: 500, color: '#1e293b' }}>ئاگادارکردنی بەڕێوەبەر لە گەیشتنی درەنگ (&gt;{settings.lateAlertMinutes} خولەک)</Typography>} 
                      />
                      {settings.lateNotifications && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, pl: 2, pb: 1, pt: 1 }}>
                          <Typography variant="body2" sx={{ color: '#475569' }}>خولەکەکان:</Typography>
                          <TextField 
                            type="number"
                            size="small"
                            value={settings.lateAlertMinutes}
                            onChange={(e) => handleChange('lateAlertMinutes', parseInt(e.target.value) || 0)}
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
                        control={<Switch disabled={saving} checked={settings.enableMissedPunchAlert} onChange={(e) => handleChange('enableMissedPunchAlert', e.target.checked)} />} 
                        label={<Typography variant="body2" sx={{ fontWeight: 500, color: '#1e293b' }}>ئاگادارکردنەوەی ستاف لە کاتی بیرچوونی پەنجەمۆری دەرچوون</Typography>} 
                      />
                    </Box>
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ border: '1px solid #f1f5f9', borderRadius: 2, p: 1, bgcolor: '#fafafa' }}>
                      <FormControlLabel 
                        sx={{ m: 0, width: '100%', display: 'flex', justifyContent: 'space-between', p: 0.5, '&:hover': { bgcolor: '#f8fafc', borderRadius: 2 } }}
                        labelPlacement="start"
                        control={<Switch disabled={saving} checked={settings.hrAbsenceAlerts} onChange={(e) => handleChange('hrAbsenceAlerts', e.target.checked)} />} 
                        label={<Typography variant="body2" sx={{ fontWeight: 500, color: '#1e293b' }}>ئاگادارکردنی HR لە نەهاتنی بەردەوام ({settings.absentAlertDays} ڕۆژ)</Typography>} 
                      />
                      {settings.hrAbsenceAlerts && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, pl: 2, pb: 1, pt: 1 }}>
                          <Typography variant="body2" sx={{ color: '#475569' }}>ڕۆژەکان:</Typography>
                          <TextField 
                            type="number"
                            size="small"
                            value={settings.absentAlertDays}
                            onChange={(e) => handleChange('absentAlertDays', parseInt(e.target.value) || 0)}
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
