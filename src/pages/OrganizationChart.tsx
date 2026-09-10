import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Card, Avatar, Chip, CircularProgress,
  Tooltip, IconButton, TextField, InputAdornment
} from '@mui/material';
import { Network, Search, ChevronDown, ChevronRight, Users } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { departmentsApi, employeesApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';

const DEPT_COLORS = [
  '#2b7cee', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
  '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#6366f1',
];

const roleOrder: Record<string, number> = {
  SUPER_ADMIN: 0, HR_MANAGER: 1, DEPT_HEAD: 2, STAFF: 3,
};

function roleLabel(role: any) {
  const name = typeof role === 'string' ? role : (role?.name ?? '');
  const n = name.replace(/_/g, ' ');
  if (n === 'SUPER ADMIN') return 'سوپەر ئەدمین';
  if (n === 'HR MANAGER') return 'بەڕێوەبەری HR';
  if (n === 'DEPT HEAD') return 'سەرۆکی بەش';
  if (n === 'STAFF') return 'کارمەند';
  return n;
}

function roleNameOf(role: any): string {
  return typeof role === 'string' ? role : (role?.name ?? '');
}

function OrgCard({ emp, color }: { emp: any; color: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2 }}
    >
      <Tooltip title={`${emp.jobTitle} · ${emp.email ?? ''}`} placement="top">
        <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 hover:shadow-md transition-shadow relative overflow-hidden text-center cursor-default min-w-[140px] max-w-[160px] p-3">
          {/* subtle top color bar */}
          <div style={{ backgroundColor: color }} className="absolute top-0 left-0 right-0 h-1" />
          <Avatar
            src={emp.avatar}
            sx={{ width: 48, height: 48, mx: 'auto', mb: 1, border: `2px solid ${color}40`, mt: 1 }}
          />
          <Typography variant="caption" fontWeight={800} display="block" noWrap sx={{ color: '#111' }}>
            {emp.firstName} {emp.lastName}
          </Typography>
          <Typography variant="caption" display="block" noWrap sx={{ fontSize: 11, color: '#555', mb: 1 }}>
            {emp.jobTitle}
          </Typography>
          <Chip
            label={roleLabel(emp.role)}
            size="small"
            sx={{ fontSize: 10, height: 20, bgcolor: color + '15', color, fontWeight: 700 }}
          />
        </div>
      </Tooltip>
    </motion.div>
  );
}

function DeptSection({ dept, employees, color, idx }: { dept: any; employees: any[]; color: string; idx: number }) {
  const [open, setOpen] = useState(true);
  const head = employees.find(e => e.id === dept.headId);
  const deptEmps = employees.filter(e => e.departmentId === dept.id);
  const sorted = [...deptEmps].sort((a, b) => (roleOrder[roleNameOf(a.role)] ?? 9) - (roleOrder[roleNameOf(b.role)] ?? 9));

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: idx * 0.06, duration: 0.3 }}
    >
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden min-w-[240px]">
        {/* Department header */}
        <Box
          sx={{
            display: 'flex', alignItems: 'center', gap: 1,
            bgcolor: color + '0f', color: color, px: 2.5, py: 2, cursor: 'pointer',
            borderBottom: open ? '1px solid #f3f4f6' : 'none'
          }}
          onClick={() => setOpen(o => !o)}
        >
          <Users size={18} />
          <Typography variant="subtitle2" fontWeight={800} sx={{ flex: 1 }}>
            {dept.name}
          </Typography>
          <Chip
            label={sorted.length}
            size="small"
            sx={{ bgcolor: color, color: 'white', fontWeight: 700, fontSize: 11, height: 20 }}
          />
          <IconButton size="small" sx={{ color: color, p: 0.5 }}>
            {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
          </IconButton>
        </Box>

        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25 }}
              style={{ overflow: 'hidden' }}
            >
              <Box sx={{ p: 2.5, display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'center', bgcolor: '#f9fafb' }}>
                {sorted.length === 0 ? (
                  <Typography variant="caption" color="text.secondary">هیچ کارمەندێک نییە</Typography>
                ) : sorted.map(emp => (
                  <OrgCard key={emp.id} emp={emp} color={color} />
                ))}
              </Box>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

export default function OrganizationChart() {
  const { t } = useLanguage();
  const [depts, setDepts] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    Promise.all([
      departmentsApi.getAll(),
      employeesApi.getAll(),
    ]).then(([d, e]) => {
      setDepts(Array.isArray(d) ? d : []);
      setEmployees(Array.isArray(e) ? e : []);
    }).finally(() => setLoading(false));
  }, []);

  /* ── Org admins (no dept) ── */
  const admins = employees
    .filter(e => roleNameOf(e.role) === 'SUPER_ADMIN' || roleNameOf(e.role) === 'HR_MANAGER')
    .sort((a, b) => (roleOrder[roleNameOf(a.role)] ?? 9) - (roleOrder[roleNameOf(b.role)] ?? 9));

  /* ── Filter by search ── */
  const q = search.toLowerCase();
  const filteredDepts = q
    ? depts.filter(d =>
        d.name.toLowerCase().includes(q) ||
        employees.some(e => e.departmentId === d.id && `${e.firstName} ${e.lastName}`.toLowerCase().includes(q))
      )
    : depts;

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
        <Network size={28} color="#2b7cee" />
        <Typography variant="h4" fontWeight={700}>{t('orgChart')}</Typography>
      </Box>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        {t('orgChartDescription')} — {employees.length} {t('staff')} / {depts.length} {t('departments')}
      </Typography>

      <TextField
        size="small"
        placeholder={t('searchDeptOrEmployee')}
        value={search}
        onChange={e => setSearch(e.target.value)}
        sx={{ mb: 4, width: 340 }}
        InputProps={{
          startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment>,
        }}
      />

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
      ) : (
        <>
          {/* ── Top level: Admins ── */}
          {admins.length > 0 && (
            <Box sx={{ mb: 4 }}>
              <Typography variant="overline" color="text.secondary" sx={{ mb: 2, display: 'block', letterSpacing: 2 }}>
                بەڕێوەبردنی ڕێکخراو
              </Typography>
              <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                {admins.map(a => <OrgCard key={a.id} emp={a} color="#2b7cee" />)}
              </Box>

              {/* Connector line */}
              <Box sx={{ width: 2, height: 40, bgcolor: 'divider', mx: 'auto', my: 1 }} />
              <Box sx={{ width: '80%', height: 2, bgcolor: 'divider', mx: 'auto', mb: 1 }} />
            </Box>
          )}

          {/* ── Departments grid ── */}
          <Typography variant="overline" color="text.secondary" sx={{ mb: 2, display: 'block', letterSpacing: 2 }}>
            بەشەکان ({filteredDepts.length})
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 3, alignItems: 'flex-start' }}>
            {filteredDepts.map((dept, idx) => (
              <DeptSection
                key={dept.id}
                dept={dept}
                employees={employees}
                color={DEPT_COLORS[idx % DEPT_COLORS.length]}
                idx={idx}
              />
            ))}
          </Box>

          {filteredDepts.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 6 }}>
              هیچ بەشێک نەدۆزرایەوە بۆ "{search}"
            </Typography>
          )}
        </>
      )}
    </Box>
  );
}
