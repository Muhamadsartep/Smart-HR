import React, { useState, useEffect, useMemo } from 'react';
import {
  Box, Typography, Card, CardContent, Grid, TextField, MenuItem, Button,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Chip, Avatar, Skeleton
} from '@mui/material';
import { motion } from 'motion/react';
import { useLanguage } from '../contexts/LanguageContext';
import { Download, Filter, Search, TrendingUp, PieChart as PieIcon, FileText } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area
} from 'recharts';
import { leavesApi } from '../services/api';

const TYPE_LABEL: Record<string, string> = {
  ANNUAL: 'Annual Leave', SICK: 'Sick Leave',
  MATERNITY: 'Maternity Leave', EMERGENCY: 'Emergency Leave', UNPAID: 'Unpaid Leave',
};
const STATUS_LABEL: Record<string, string> = {
  PENDING_HEAD: 'Pending Head', PENDING_HR: 'Pending HR', APPROVED: 'Approved', REJECTED: 'Rejected',
};

const TYPE_STYLE: Record<string, { bg: string; color: string }> = {
  ANNUAL:    { bg: '#e0f2fe', color: '#0284c7' },
  SICK:      { bg: '#fee2e2', color: '#dc2626' },
  MATERNITY: { bg: '#f3e8ff', color: '#9333ea' },
  EMERGENCY: { bg: '#fef3c7', color: '#d97706' },
  UNPAID:    { bg: '#f1f5f9', color: '#64748b' },
};
const STATUS_STYLE: Record<string, { bg: string; color: string }> = {
  APPROVED:     { bg: '#dcfce7', color: '#16a34a' },
  REJECTED:     { bg: '#fee2e2', color: '#dc2626' },
  PENDING_HEAD: { bg: '#fef3c7', color: '#d97706' },
  PENDING_HR:   { bg: '#fef3c7', color: '#d97706' },
};

interface AnalyticsData {
  year: number;
  monthlyTrends: Array<{ month: string; SICK: number; ANNUAL: number; MATERNITY: number; EMERGENCY: number; UNPAID: number }>;
  departmentLeaves: Array<{ dept: string; total: number }>;
  typeBreakdown: Array<{ name: string; value: number }>;
  detailedRecords: Array<{
    id: string; name: string; role: string; dept: string; type: string;
    startDate: string; endDate: string; days: number; status: string; reason: string;
  }>;
}

export default function LeaveAnalytics() {
  const { t } = useLanguage();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('All');
  const [deptFilter, setDeptFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');

  useEffect(() => {
    setLoading(true);
    leavesApi.getAnalytics(year).then(d => {
      setData(d);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [year]);

  const departments = useMemo(
    () => data ? ['All', ...data.departmentLeaves.map(d => d.dept)] : ['All'],
    [data]
  );

  const filteredRecords = useMemo(() => {
    if (!data) return [];
    return data.detailedRecords.filter(r => {
      const matchType = typeFilter === 'All' || r.type === typeFilter;
      const matchDept = deptFilter === 'All' || r.dept === deptFilter;
      const matchSearch = !search || r.name.toLowerCase().includes(search.toLowerCase());
      return matchType && matchDept && matchSearch;
    });
  }, [data, typeFilter, deptFilter, search]);

  const handleApplyFilters = () => setSearch(searchInput);

  // ── Employee-specific analytics ─────────────────────────────
  const [selectedEmpName, setSelectedEmpName] = useState('');

  const uniqueEmployeeNames = useMemo(() => {
    if (!data) return [];
    const names = [...new Set(data.detailedRecords.map(r => r.name))].sort();
    return names;
  }, [data]);

  const empRecords = useMemo(() => {
    if (!data || !selectedEmpName) return [];
    return data.detailedRecords.filter(r => r.name === selectedEmpName);
  }, [data, selectedEmpName]);

  const now = new Date();
  const empStats = useMemo(() => {
    const approved = empRecords.filter(r => r.status === 'APPROVED');
    const startOfWeek = new Date(now); startOfWeek.setDate(now.getDate() - now.getDay());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const thisYear = approved.reduce((s, r) => s + r.days, 0);
    const thisMonth = approved.filter(r => new Date(r.startDate) >= startOfMonth).reduce((s, r) => s + r.days, 0);
    const thisWeek = approved.filter(r => new Date(r.startDate) >= startOfWeek).reduce((s, r) => s + r.days, 0);

    const byType: Record<string, number> = {};
    approved.forEach(r => { byType[r.type] = (byType[r.type] || 0) + r.days; });

    return { thisYear, thisMonth, thisWeek, byType };
  }, [empRecords]);

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 1600, mx: 'auto' }}>
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'flex-start', md: 'center' }, mb: 4, gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, mb: 1, background: 'linear-gradient(45deg, #8b5cf6, #3b82f6)', backgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            {t('leaveAnalyticsDeepDive')}
          </Typography>
          <Typography variant="body1" color="text.secondary">
            {t('comprehensiveAnalysis')} · Live database {data ? `(${data.year})` : ''}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
          <TextField
            select size="small" label={t('yearLabel')} value={year}
            onChange={e => setYear(Number(e.target.value))}
            sx={{ width: 100 }}
          >
            {[currentYear, currentYear - 1, currentYear - 2].map(y => (
              <MenuItem key={y} value={y}>{y}</MenuItem>
            ))}
          </TextField>
          <Button variant="outlined" startIcon={<Download size={18} />} sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}>
            {t('exportFullReport')}
          </Button>
        </Box>
      </Box>

      {/* Filters */}
      <Card sx={{ mb: 4, borderRadius: 3, boxShadow: '0 4px 20px rgba(0,0,0,0.05)' }}>
        <CardContent sx={{ p: 3 }}>
          <Grid container spacing={3} alignItems="center">
            <Grid size={{ xs: 12, md: 3 }}>
              <TextField select fullWidth label={t('department')} value={deptFilter}
                onChange={e => setDeptFilter(e.target.value)} variant="outlined" size="small">
                {departments.map(d => (
                  <MenuItem key={d} value={d}>{d === 'All' ? t('leaveAllDeptLabel') : d}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, md: 3 }}>
              <TextField select fullWidth label={t('leaveType')} value={typeFilter}
                onChange={e => setTypeFilter(e.target.value)} variant="outlined" size="small">
                <MenuItem value="All">{t('allTypes')}</MenuItem>
                {Object.entries(TYPE_LABEL).map(([k, v]) => (
                  <MenuItem key={k} value={k}>{v}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <TextField fullWidth placeholder={t('searchEmployee')} variant="outlined" size="small"
                value={searchInput} onChange={e => setSearchInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleApplyFilters()}
                InputProps={{ startAdornment: <Search size={18} style={{ marginRight: 8, color: '#9ca3af' }} /> }}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 2 }}>
              <Button fullWidth variant="contained" startIcon={<Filter size={18} />}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
                onClick={handleApplyFilters}>
                {t('applyFilters')}
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Charts */}
      <Grid container spacing={4} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, lg: 8 }}>
          <Card sx={{ height: '100%', borderRadius: 3, boxShadow: '0 4px 20px rgba(0,0,0,0.05)' }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 3, display: 'flex', alignItems: 'center', gap: 1 }}>
                <TrendingUp size={20} color="#3b82f6" />
                {t('yearlyLeaveTrends')} — {year}
              </Typography>
              {loading ? (
                <Skeleton variant="rectangular" height={350} sx={{ borderRadius: 2 }} />
              ) : (
                <Box sx={{ height: 350 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data?.monthlyTrends || []} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorSick" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3}/>
                          <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                        </linearGradient>
                        <linearGradient id="colorAnnual" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/>
                          <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                      <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#6b7280', fontSize: 12 }} dy={10} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: '#6b7280', fontSize: 12 }} dx={-10} allowDecimals={false} />
                      <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.1)' }} itemStyle={{ fontWeight: 600 }} />
                      <Area type="monotone" dataKey="ANNUAL" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorAnnual)" name={t('annualLeave')} />
                      <Area type="monotone" dataKey="SICK" stroke="#ef4444" strokeWidth={3} fillOpacity={1} fill="url(#colorSick)" name={t('sickLeave')} />
                    </AreaChart>
                  </ResponsiveContainer>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, lg: 4 }}>
          <Card sx={{ height: '100%', borderRadius: 3, boxShadow: '0 4px 20px rgba(0,0,0,0.05)' }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 3, display: 'flex', alignItems: 'center', gap: 1 }}>
                <PieIcon size={20} color="#8b5cf6" />
                {t('leavesByDepartment')}
              </Typography>
              {loading ? (
                <Skeleton variant="rectangular" height={350} sx={{ borderRadius: 2 }} />
              ) : (
                <Box sx={{ height: 350 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data?.departmentLeaves || []}
                      layout="vertical"
                      margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" />
                      <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: '#6b7280', fontSize: 12 }} allowDecimals={false} />
                      <YAxis dataKey="dept" type="category" axisLine={false} tickLine={false} tick={{ fill: '#374151', fontSize: 12, fontWeight: 500 }} width={90} />
                      <Tooltip cursor={{ fill: '#f3f4f6' }} contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.1)' }} />
                      <Bar dataKey="total" fill="#8b5cf6" radius={[0, 4, 4, 0]} barSize={22} name={t('leaveRequests')} />
                    </BarChart>
                  </ResponsiveContainer>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Detailed Records Table */}
      <Card sx={{ borderRadius: 3, boxShadow: '0 4px 20px rgba(0,0,0,0.05)', overflow: 'hidden' }}>
        <Box sx={{ p: 3, borderBottom: '1px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="h6" sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
            <FileText size={20} color="#10b981" />
            {t('detailedLeaveRecords')}
          </Typography>
          <Chip
            label={loading ? 'Loading…' : `${filteredRecords.length} records`}
            size="small"
            sx={{ bgcolor: '#10b98115', color: '#10b981', fontWeight: 600 }}
          />
        </Box>
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table sx={{ minWidth: 800 }}>
            <TableHead sx={{ bgcolor: '#f9fafb' }}>
              <TableRow>
                <TableCell sx={{ fontWeight: 600, color: '#6b7280', py: 2 }}>{t('employee')}</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#6b7280', py: 2 }}>{t('department')}</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#6b7280', py: 2 }}>{t('leaveType')}</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#6b7280', py: 2 }}>{t('duration')}</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#6b7280', py: 2 }}>{t('days')}</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#6b7280', py: 2 }}>{t('status')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading
                ? [1,2,3,4,5].map(i => (
                    <TableRow key={i}>
                      {[1,2,3,4,5,6].map(j => (
                        <TableCell key={j}><Skeleton /></TableCell>
                      ))}
                    </TableRow>
                  ))
                : filteredRecords.map(record => {
                    const ts = TYPE_STYLE[record.type] || { bg: '#f1f5f9', color: '#64748b' };
                    const ss = STATUS_STYLE[record.status] || { bg: '#fef3c7', color: '#d97706' };
                    return (
                      <TableRow key={record.id} hover sx={{ '&:last-child td': { border: 0 } }}>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                            <Avatar sx={{ width: 36, height: 36, bgcolor: 'primary.main', fontSize: '0.875rem', fontWeight: 600 }}>
                              {record.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                            </Avatar>
                            <Box>
                              <Typography variant="body2" sx={{ fontWeight: 600, color: '#111827' }}>{record.name}</Typography>
                              <Typography variant="caption" sx={{ color: '#6b7280' }}>{record.role}</Typography>
                            </Box>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: '#374151', fontWeight: 500 }}>{record.dept}</Typography>
                        </TableCell>
                        <TableCell>
                          <Chip label={TYPE_LABEL[record.type] || record.type} size="small" sx={{ bgcolor: ts.bg, color: ts.color, fontWeight: 600, borderRadius: 2 }} />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 500 }}>{record.startDate.slice(0,10)}</Typography>
                          <Typography variant="caption" color="text.secondary">to {record.endDate.slice(0,10)}</Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>{record.days}</Typography>
                        </TableCell>
                        <TableCell>
                          <Chip label={STATUS_LABEL[record.status] || record.status} size="small" sx={{ bgcolor: ss.bg, color: ss.color, fontWeight: 600 }} />
                        </TableCell>
                      </TableRow>
                    );
                  })
              }
              {!loading && filteredRecords.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} sx={{ textAlign: 'center', py: 6, color: '#9ca3af' }}>
                    No records match the current filters.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      {/* ── Employee-Specific Analytics ─────────────────────── */}
      <Card sx={{ mt: 4, borderRadius: 3, boxShadow: '0 4px 20px rgba(0,0,0,0.05)', border: '1px solid', borderColor: 'divider' }}>
        <CardContent sx={{ p: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 3 }}>
            <Box sx={{ p: 1.5, bgcolor: '#8b5cf618', borderRadius: 2, color: '#8b5cf6', display: 'flex' }}>
              <Search size={20} />
            </Box>
            <Box>
              <Typography variant="h6" fontWeight={700}>{t('employeeLeaveAnalytics')}</Typography>
              <Typography variant="body2" color="text.secondary">Select an employee to see their leave breakdown</Typography>
            </Box>
          </Box>

          <TextField
            select fullWidth size="small"
            label={t('selectEmployee')}
            value={selectedEmpName}
            onChange={e => setSelectedEmpName(e.target.value)}
            sx={{ mb: 3, maxWidth: 360 }}
          >
            <MenuItem value="">— {t('selectEmployee')} —</MenuItem>
            {uniqueEmployeeNames.map(name => (
              <MenuItem key={name} value={name}>{name}</MenuItem>
            ))}
          </TextField>

          {selectedEmpName && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              {/* Summary stats */}
              <Grid container spacing={3} sx={{ mb: 3 }}>
                {[
                  { label: t('totalThisYear'), value: empStats.thisYear, color: '#8b5cf6', icon: <TrendingUp size={18} /> },
                  { label: t('totalThisMonth'), value: empStats.thisMonth, color: '#3b82f6', icon: <FileText size={18} /> },
                  { label: t('totalThisWeek'), value: empStats.thisWeek, color: '#10b981', icon: <PieIcon size={18} /> },
                  { label: 'Total Records', value: empRecords.length, color: '#f59e0b', icon: <Filter size={18} /> },
                ].map(stat => (
                  <Grid size={{ xs: 6, md: 3 }} key={stat.label}>
                    <Box sx={{
                      p: 2.5, borderRadius: 3, border: '1px solid', borderColor: stat.color + '30',
                      bgcolor: stat.color + '08', textAlign: 'center',
                    }}>
                      <Box sx={{ color: stat.color, display: 'flex', justifyContent: 'center', mb: 1 }}>{stat.icon}</Box>
                      <Typography variant="h4" fontWeight={800} sx={{ color: stat.color, lineHeight: 1 }}>{stat.value}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>days</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, fontWeight: 600 }}>{stat.label}</Typography>
                    </Box>
                  </Grid>
                ))}
              </Grid>

              {/* By type breakdown */}
              {Object.keys(empStats.byType).length > 0 && (
                <Box>
                  <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 2 }}>Leave Breakdown by Type (Approved)</Typography>
                  <Grid container spacing={2}>
                    {Object.entries(empStats.byType).map(([type, days]) => {
                      const style = TYPE_STYLE[type] || { bg: '#f1f5f9', color: '#64748b' };
                      return (
                        <Grid size={{ xs: 12, sm: 6, md: 4 }} key={type}>
                          <Box sx={{
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            p: 2, borderRadius: 2, bgcolor: style.bg, border: '1px solid', borderColor: style.color + '30',
                          }}>
                            <Chip label={TYPE_LABEL[type] || type} size="small"
                              sx={{ bgcolor: 'transparent', color: style.color, fontWeight: 700, border: 'none' }} />
                            <Typography fontWeight={800} sx={{ color: style.color }}>{days} days</Typography>
                          </Box>
                        </Grid>
                      );
                    })}
                  </Grid>
                </Box>
              )}

              {/* Employee's leave history table */}
              {empRecords.length > 0 && (
                <Box sx={{ mt: 3 }}>
                  <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.5 }}>All Leave Records — {selectedEmpName}</Typography>
                  <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', maxHeight: 300, overflow: 'auto' }}>
                    <Table size="small" stickyHeader>
                      <TableHead>
                        <TableRow sx={{ bgcolor: 'action.hover' }}>
                          {['Type', 'Start', 'End', 'Days', 'Status'].map(h => (
                            <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {empRecords.map(r => {
                          const ts = TYPE_STYLE[r.type] || { bg: '#f1f5f9', color: '#64748b' };
                          const ss = STATUS_STYLE[r.status] || { bg: '#fef3c7', color: '#d97706' };
                          return (
                            <TableRow key={r.id} hover>
                              <TableCell><Chip label={TYPE_LABEL[r.type] || r.type} size="small" sx={{ bgcolor: ts.bg, color: ts.color, fontWeight: 700 }} /></TableCell>
                              <TableCell><Typography variant="caption" fontWeight={600}>{r.startDate.slice(0, 10)}</Typography></TableCell>
                              <TableCell><Typography variant="caption" fontWeight={600}>{r.endDate.slice(0, 10)}</Typography></TableCell>
                              <TableCell><Typography variant="body2" fontWeight={800}>{r.days}</Typography></TableCell>
                              <TableCell><Chip label={STATUS_LABEL[r.status] || r.status} size="small" sx={{ bgcolor: ss.bg, color: ss.color, fontWeight: 700 }} /></TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Box>
              )}
            </motion.div>
          )}

          {!selectedEmpName && (
            <Box sx={{ textAlign: 'center', py: 6, color: 'text.disabled' }}>
              <Search size={40} />
              <Typography variant="body1" sx={{ mt: 2, fontWeight: 600 }}>Select an employee above to view their leave analytics</Typography>
            </Box>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
