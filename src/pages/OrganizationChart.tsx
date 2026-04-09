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
  return name.replace(/_/g, ' ');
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
        <Card sx={{
          p: 1.5,
          minWidth: 130,
          maxWidth: 150,
          textAlign: 'center',
          border: '2px solid',
          borderColor: color,
          borderRadius: 3,
          boxShadow: `0 4px 16px ${color}22`,
          cursor: 'default',
          transition: 'box-shadow .2s',
          '&:hover': { boxShadow: `0 6px 24px ${color}44` },
          bgcolor: 'background.paper',
        }}>
          <Avatar
            src={emp.avatar}
            sx={{ width: 44, height: 44, mx: 'auto', mb: 0.5, border: `2px solid ${color}` }}
          />
          <Typography variant="caption" fontWeight={700} display="block" noWrap>
            {emp.firstName} {emp.lastName}
          </Typography>
          <Typography variant="caption" color="text.secondary" display="block" noWrap sx={{ fontSize: 10 }}>
            {emp.jobTitle}
          </Typography>
          <Chip
            label={roleLabel(emp.role)}
            size="small"
            sx={{ mt: 0.5, fontSize: 9, height: 18, bgcolor: color + '22', color }}
          />
        </Card>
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
      <Card sx={{
        border: '2px solid',
        borderColor: color,
        borderRadius: 4,
        overflow: 'hidden',
        minWidth: 220,
        bgcolor: 'background.paper',
        boxShadow: `0 2px 12px ${color}18`,
      }}>
        {/* Department header */}
        <Box
          sx={{
            display: 'flex', alignItems: 'center', gap: 1,
            bgcolor: color, color: 'white', px: 2, py: 1.5, cursor: 'pointer',
          }}
          onClick={() => setOpen(o => !o)}
        >
          <Users size={16} />
          <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1 }}>
            {dept.name}
          </Typography>
          <Chip
            label={sorted.length}
            size="small"
            sx={{ bgcolor: 'rgba(255,255,255,0.25)', color: 'white', fontWeight: 700, fontSize: 10 }}
          />
          <IconButton size="small" sx={{ color: 'white' }}>
            {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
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
              <Box sx={{ p: 2, display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'center' }}>
                {sorted.length === 0 ? (
                  <Typography variant="caption" color="text.secondary">No staff</Typography>
                ) : sorted.map(emp => (
                  <OrgCard key={emp.id} emp={emp} color={color} />
                ))}
              </Box>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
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
                ORGANISATION LEADERSHIP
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
            DEPARTMENTS ({filteredDepts.length})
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
              No departments match "{search}"
            </Typography>
          )}
        </>
      )}
    </Box>
  );
}
