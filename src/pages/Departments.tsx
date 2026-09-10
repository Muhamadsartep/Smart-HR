import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, MenuItem, Avatar, Divider, Alert, Chip,
} from '@mui/material';
import { Building2, Users, Plus, Briefcase, BarChart3, Layers, Cog, X, Trash2, RefreshCw, Crown, ArrowLeft, ChevronDown, Search, Filter } from 'lucide-react';
import { motion } from 'motion/react';
import { departmentsApi, employeesApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { toast } from '../lib/toast';

interface DeptEmployee {
  id: string;
  firstName: string;
  lastName: string;
  jobTitle: string;
  role: string | { id: string; name: string };
  avatar: string | null;
  email: string;
  status: string;
}

function getRoleName(role: DeptEmployee['role']): string {
  if (!role) return '';
  if (typeof role === 'string') return role;
  return role.name ?? '';
}

interface Department {
  id: string;
  name: string;
  code: string;
  headId: string | null;
  _count: { employees: number };
  employees?: DeptEmployee[];
  createdAt: string;
}

const DEPT_STYLES: Record<string, { color: string; icon: React.ReactNode }> = {
  // Kurdish names
  'بÛ•شÛŒ کارگÛŽÚ•ÛŒ':      { color: '#64748b', icon: <Building2 size={20} /> },
  'بÛ•شÛŒ تÛ•کÙ†Û•Ù„Û†جÛŒا':   { color: '#06b6d4', icon: <Layers size={20} /> },
  'بÛ•شÛŒ داراÛŒÛŒ':       { color: '#10b981', icon: <BarChart3 size={20} /> },
  'بÛ•شÛŒ کارÙ…Û•Ù†دÛŒ':     { color: '#8b5cf6', icon: <Users size={20} /> },
  'بÛ•شÛŒ کارگÛ•ÛŒÛŒ':      { color: '#f59e0b', icon: <Cog size={20} /> },
  'بÛ•شÛŒ فرÛ†شتÙ†':       { color: '#ef4444', icon: <Briefcase size={20} /> },
  'بÛ•شÛŒ Ù…ارکÛ•تÛŒÙ†گ':    { color: '#ec4899', icon: <Briefcase size={20} /> },
  'بÛ•شÛŒ Ù‡Û•ڵگرتÙ†':      { color: '#f97316', icon: <Users size={20} /> },
  // English fallbacks (codes / legacy)
  Administration: { color: '#64748b', icon: <Building2 size={20} /> },
  ADMIN:          { color: '#64748b', icon: <Building2 size={20} /> },
  HR:             { color: '#8b5cf6', icon: <Users size={20} /> },
  Finance:        { color: '#10b981', icon: <BarChart3 size={20} /> },
  Operations:     { color: '#f59e0b', icon: <Cog size={20} /> },
  Engineering:    { color: '#06b6d4', icon: <Layers size={20} /> },
  Sales:          { color: '#ef4444', icon: <Briefcase size={20} /> },
  Marketing:      { color: '#ec4899', icon: <Briefcase size={20} /> },
};

function getDeptStyle(name: string, code: string) {
  return (
    DEPT_STYLES[name] ||
    DEPT_STYLES[code] ||
    { color: '#2b7cee', icon: <Building2 size={20} /> }
  );
}

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'بÛ•Ú•ÛŽÙˆÛ•بÛ•رÛŒ سÛŒستÛ•Ù…',
  HR_MANAGER: 'بÛ•Ú•ÛŽÙˆÛ•بÛ•رÛŒ HR',
  DEPT_HEAD: 'سÛ•رÛ†کÛŒ بÛ•ش',
  STAFF: 'ستاف',
};

function getInitials(first: string, last: string) {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

const EMPTY_FORM = { name: '', code: '', headId: '' };

const BORDER_COLORS = [
  'border-t-blue-500',
  'border-t-emerald-500',
  'border-t-purple-500',
  'border-t-amber-500',
  'border-t-pink-500',
  'border-t-cyan-500',
  'border-t-rose-500',
  'border-t-indigo-500'
];

// ── Card skeleton (pure Tailwind + animate-pulse) ─────────────────────────
function DeptCardSkeleton() {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 shadow-sm p-5 flex flex-col gap-4 animate-pulse">
      <div className="flex items-start justify-between">
        <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800" />
        <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-slate-800" />
      </div>
      <div className="space-y-2">
        <div className="h-5 w-3/5 rounded bg-slate-100 dark:bg-slate-800" />
        <div className="h-4 w-2/5 rounded-full bg-slate-100 dark:bg-slate-800" />
      </div>
      <div className="space-y-2">
        <div className="flex justify-between">
          <div className="h-3 w-24 rounded bg-slate-100 dark:bg-slate-800" />
          <div className="h-3 w-12 rounded bg-slate-100 dark:bg-slate-800" />
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800" />
      </div>
      <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex justify-between">
        <div className="h-3 w-20 rounded bg-slate-100 dark:bg-slate-800" />
        <div className="h-3 w-16 rounded bg-slate-100 dark:bg-slate-800" />
      </div>
    </div>
  );
}

// â”€â”€ Department card â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
interface DeptCardProps {
  dept: Department;
  index: number;
  isDeleting: boolean;
  onDelete: (dept: Department) => void;
  onViewDetails: (dept: Department) => void;
  t: (key: string) => string;
}

function DeptCard({ dept, index, isDeleting, onDelete, onViewDetails, t }: DeptCardProps) {
  const { color, icon } = getDeptStyle(dept.name, dept.code);
  const staffCount = dept._count?.employees ?? 0;
  const capacityPct = Math.min(100, (staffCount / 60) * 100);
  const isOverCapacity = staffCount > 40;
  const formattedDate = new Date(dept.createdAt).toLocaleDateString('ku', {
    day: 'numeric', month: 'long', year: 'numeric',
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: index * 0.07 }}
      className="h-full"
    >
      <div
        onClick={() => onViewDetails(dept)}
        className={`group relative flex flex-col h-full rounded-xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 border-t-4 ${BORDER_COLORS[index % BORDER_COLORS.length]} shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer ${
          isDeleting ? 'opacity-50 pointer-events-none' : ''
        }`}
      >
        {/* Body */}
        <div className="flex flex-col flex-1 p-5 gap-4">
          {/* Header row — RTL: trash sits on the right (start), icon on the left (end) */}
          <div className="flex items-start justify-between" dir="rtl">
            {/* Delete button — visually top-right in RTL (flex start) */}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onDelete(dept); }}
              disabled={isDeleting}
              className="p-1.5 rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
              title={t('deleteDepartment')}
            >
              <Trash2 size={15} />
            </button>
            {/* Department icon — visually top-left in RTL (flex end) */}
            <div
              className="flex items-center justify-center w-10 h-10 rounded-lg"
              style={{ backgroundColor: `${color}18`, color }}
            >
              {icon}
            </div>
          </div>

          {/* Name + code badge */}
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200 leading-snug">{dept.name}</h3>
            <span className="inline-flex items-center bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2.5 py-0.5 rounded-full text-xs font-medium tracking-wide">
              {dept.code}
            </span>
          </div>

          {/* Capacity bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('staffCapacity')}</span>
              <span className={`text-xs font-semibold ${isOverCapacity ? 'text-red-600' : 'text-blue-600'}`}>
                {staffCount} {t('staff')}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${isOverCapacity ? 'bg-red-500' : 'bg-blue-600'}`}
                style={{ width: `${capacityPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Footer — RTL: date on right, link on left */}
        <div className="border-t border-slate-100 dark:border-slate-800 px-5 pt-3 pb-4 flex items-center justify-between" dir="rtl">
          <span className="text-xs text-slate-400">{formattedDate}</span>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onViewDetails(dept); }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded"
          >
            <ArrowLeft size={12} />
            {'بینینی وردەکارییەکان'}
          </button>
        </div>
      </div>
    </motion.div>
  );
}

// â”€â”€ Ghost / placeholder card for empty state â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function GhostCard({ name, code, count, t }: { name: string; code: string; count: number; t: (k: string) => string }) {
  const { color, icon } = getDeptStyle(name, code);
  const capacityPct = (count / 60) * 100;
  return (
    <div className="flex flex-col h-full rounded-xl bg-white dark:bg-gray-800 border-2 border-dashed border-slate-200 dark:border-slate-700 shadow-sm p-5 gap-4 opacity-50 pointer-events-none">
      <div className="flex items-start">
        <div className="flex items-center justify-center w-10 h-10 rounded-lg" style={{ backgroundColor: `${color}18`, color }}>
          {icon}
        </div>
      </div>
      <div className="space-y-1.5">
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">{name}</h3>
        <span className="inline-flex items-center bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2.5 py-0.5 rounded-full text-xs font-medium">{code}</span>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('staffCapacity')}</span>
          <span className="text-xs font-semibold text-blue-600">{count} {t('staff')}</span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${capacityPct}%`, backgroundColor: color }} />
        </div>
      </div>
    </div>
  );
}

export default function Departments() {
  const { t } = useLanguage();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [employees, setEmployees] = useState<{ id: string; firstName: string; lastName: string; jobTitle: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const confirm = useConfirm();
  const [detailDept, setDetailDept] = useState<Department | null>(null);

  const [headSearchQuery, setHeadSearchQuery] = useState('');
  const [headDropdownOpen, setHeadDropdownOpen] = useState(false);
  const headDropdownRef = useRef<HTMLDivElement>(null);

  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);
  const [sortBy, setSortBy] = useState<'name' | 'capacity'>('name');

  const sortedDepartments = useMemo(() => {
    const sorted = [...departments];
    if (sortBy === 'name') {
      return sorted.sort((a, b) => a.name.localeCompare(b.name, 'ku'));
    } else if (sortBy === 'capacity') {
      return sorted.sort((a, b) => {
        const countA = a._count?.employees ?? 0;
        const countB = b._count?.employees ?? 0;
        return countB - countA;
      });
    }
    return sorted;
  }, [departments, sortBy]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (headDropdownRef.current && !headDropdownRef.current.contains(event.target as Node)) {
        setHeadDropdownOpen(false);
      }
      if (filterRef.current && !filterRef.current.contains(event.target as Node)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const fetchDepartments = useCallback(async () => {
    setLoading(true);
    try {
      const data = await departmentsApi.getAll();
      setDepartments(data);
    } catch (err: any) {
      toast.error(err.message || undefined);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDepartments();
    employeesApi.getAll().then(data => setEmployees(data)).catch(() => {});
  }, [fetchDepartments]);

  const handleOpen = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setOpen(true);
  };

  const handleClose = () => {
    if (submitting) return;
    setOpen(false);
    setForm(EMPTY_FORM);
    setFormError('');
  };

  const handleAdd = async () => {
    if (!form.name.trim() || !form.code.trim()) {
      setFormError('Both Department Name and Code are required.');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      await departmentsApi.create({ name: form.name.trim(), code: form.code.trim().toUpperCase(), headId: form.headId || undefined });
      toast.success();
      handleClose();
      await fetchDepartments();
    } catch (err: any) {
      setFormError(err.message || 'Failed to create department. Code or name may already exist.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (dept: Department) => {
    const ok = await confirm();
    if (!ok) return;
    setDeleting(dept.id);
    try {
      await departmentsApi.delete(dept.id);
      toast.deleted();
      setDepartments(prev => prev.filter(d => d.id !== dept.id));
    } catch (err: any) {
      toast.error(err.message || undefined);
    } finally {
      setDeleting(null);
    }
  };

  const openDetails = (dept: Department) => {
    setDetailDept(dept);
  };

  const headEmployee = detailDept?.employees?.find(e => e.id === detailDept.headId);
  const staffMembers = detailDept?.employees?.filter(e => e.id !== detailDept.headId) ?? [];

  const filteredEmployees = employees.filter(emp => 
    `${emp.firstName} ${emp.lastName} ${emp.jobTitle}`.toLowerCase().includes(headSearchQuery.toLowerCase())
  );

  const GHOST_DEPTS = [
    { name: 'بەشی کارگێڕی',    code: 'ADMIN', count: 12 },
    { name: 'بەشی تەکنەلۆجیا', code: 'TECH',  count: 8  },
    { name: 'بەشی دارایی',      code: 'FIN',   count: 6  },
    { name: 'بەشی کارمەندی',    code: 'HR',    count: 5  },
  ];

  return (
    <div className="p-4 md:p-6 lg:p-8" dir="rtl">

      {/* â”€â”€ Page header â”€â”€ */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-7">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-200">{t('departments')}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {loading ? '...' : `${departments.length} ${t('departmentSingle') || 'بەش'}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative" ref={filterRef}>
            <button
              type="button"
              onClick={() => setFilterOpen(!filterOpen)}
              className="p-2 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 rounded-md transition-colors"
            >
              <Filter size={20} />
            </button>
            {filterOpen && (
              <div className="absolute top-full left-0 rtl:right-auto rtl:left-0 z-50 bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 shadow-xl rounded-lg p-4 w-64 mt-2">
                <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-3">پۆلێنکردن (Sort)</h4>
                <div className="space-y-3">
                  <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-600 dark:text-slate-400">
                    <input type="radio" name="sort" className="w-4 h-4 text-blue-600" checked={sortBy === 'name'} onChange={() => setSortBy('name')} />
                    <span>بەپێی ناو (Name)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-600 dark:text-slate-400">
                    <input type="radio" name="sort" className="w-4 h-4 text-blue-600" checked={sortBy === 'capacity'} onChange={() => setSortBy('capacity')} />
                    <span>بەپێی توانای ستاف (Capacity)</span>
                  </label>
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={fetchDepartments}
            disabled={loading}
            title={t('refresh')}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:bg-slate-900 hover:text-slate-700 dark:text-slate-300 transition-colors disabled:opacity-50 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={handleOpen}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <Plus size={16} />
            {t('addDepartment')}
          </button>
        </div>
      </div>

      {/* â”€â”€ Department grid â”€â”€ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {loading
          ? Array.from({ length: 8 }).map((_, i) => <DeptCardSkeleton key={i} />)
          : sortedDepartments.length > 0
            ? sortedDepartments.map((dept, index) => (
                <DeptCard
                  key={dept.id}
                  dept={dept}
                  index={index}
                  isDeleting={deleting === dept.id}
                  onDelete={handleDelete}
                  onViewDetails={openDetails}
                  t={t}
                />
              ))
            : (
              <>
                {GHOST_DEPTS.map((d, i) => (
                  <motion.div
                    key={d.code}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: i * 0.07 }}
                    className="h-full"
                  >
                    <GhostCard name={d.name} code={d.code} count={d.count} t={t} />
                  </motion.div>
                ))}
                <div className="col-span-full flex flex-col items-center justify-center py-10 text-center">
                  <Building2 size={40} className="text-slate-300 mb-3" />
                  <h3 className="text-base font-semibold text-slate-500 dark:text-slate-400 mb-1">{t('noDataAvailable')}</h3>
                  <p className="text-sm text-slate-400 mb-4">{t('addDepartmentPrompt')}</p>
                  <button
                    type="button"
                    onClick={handleOpen}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm"
                  >
                    <Plus size={16} />
                    {t('addDepartment')}
                  </button>
                </div>
              </>
            )
        }
      </div>

      {/* â”€â”€ Add Department Dialog â”€â”€ */}
      <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          {t('addDepartment')}
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 dark:bg-slate-800 hover:text-slate-600 dark:text-slate-400 transition-colors"
          >
            <X size={18} />
          </button>
        </DialogTitle>
        <DialogContent dividers>
          <div className="flex flex-col gap-4 pt-1">
            <TextField
              fullWidth
              label={t('departmentName')}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              disabled={submitting}
            />
            <TextField
              fullWidth
              label={t('departmentCode')}
              placeholder={t('deptCodePlaceholder')}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              disabled={submitting}
              inputProps={{ maxLength: 10 }}
            />
            <div className="relative" ref={headDropdownRef}>
              <label className="block text-[0.8rem] font-bold text-slate-500 dark:text-slate-400 mb-1.5 uppercase tracking-wider">{t('departmentHead')}</label>
              <div 
                className={`flex items-center justify-between w-full px-3 py-3.5 border rounded-lg bg-white dark:bg-gray-800 cursor-pointer transition-colors ${headDropdownOpen ? 'border-blue-500 ring-1 ring-blue-500' : 'border-slate-300 dark:border-slate-600 hover:border-slate-400'} ${submitting ? 'opacity-50 pointer-events-none' : ''}`}
                onClick={() => setHeadDropdownOpen(!headDropdownOpen)}
              >
                <span className={form.headId ? "text-slate-800 dark:text-slate-200 font-medium text-[0.95rem]" : "text-slate-400 text-[0.95rem]"}>
                  {form.headId ? (() => {
                    const emp = employees.find(e => e.id === form.headId);
                    return emp ? `${emp.firstName} ${emp.lastName}` : t('noDataAvailable');
                  })() : `— ${t('noDataAvailable')} —`}
                </span>
                <ChevronDown size={18} className={`text-slate-400 transition-transform ${headDropdownOpen ? 'rotate-180' : ''}`} />
              </div>
              
              {headDropdownOpen && (
                <div className="absolute z-50 w-full bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 shadow-xl rounded-lg mt-1.5 overflow-hidden">
                  <input 
                    type="text" 
                    placeholder="گەڕان بەدوای ناو..." 
                    className="w-full p-2 border-b border-slate-200 dark:border-slate-700 focus:outline-none text-sm text-slate-700 dark:text-slate-300" 
                    value={headSearchQuery}
                    onChange={(e) => setHeadSearchQuery(e.target.value)}
                    autoFocus
                  />
                  <ul className="max-h-56 overflow-y-auto p-1.5 scrollbar-thin scrollbar-thumb-slate-200">
                    <li 
                      className="px-3 py-2 text-sm font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:bg-slate-900 hover:text-slate-700 dark:text-slate-300 cursor-pointer rounded-md transition-colors"
                      onClick={() => {
                        setForm({ ...form, headId: '' });
                        setHeadDropdownOpen(false);
                      }}
                    >
                      — {t('noDataAvailable')} —
                    </li>
                    {filteredEmployees.map(emp => (
                      <li
                        key={emp.id}
                        className="flex justify-between items-center px-3 py-2 hover:bg-slate-50 dark:bg-slate-900 cursor-pointer rounded-md transition-colors"
                        onClick={() => {
                          setForm({ ...form, headId: emp.id });
                          setHeadDropdownOpen(false);
                          setHeadSearchQuery('');
                        }}
                      >
                        <span className="font-medium text-sm text-slate-800 dark:text-slate-200">{emp.firstName} {emp.lastName}</span>
                        <span className="text-[0.65rem] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded rtl:ml-0 rtl:mr-3 ml-3 tracking-wide">{emp.jobTitle}</span>
                      </li>
                    ))}
                    {filteredEmployees.length === 0 && (
                      <li className="px-3 py-4 text-center text-sm font-medium text-slate-400">
                        No results found
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>
            {formError && <Alert severity="error">{formError}</Alert>}
          </div>
        </DialogContent>
        <DialogActions sx={{ p: 2.5 }}>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 transition-colors disabled:opacity-50"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={handleAdd}
            disabled={submitting || !form.name.trim() || !form.code.trim()}
            className="px-5 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? '...' : t('addDepartment')}
          </button>
        </DialogActions>
      </Dialog>

      {/* â”€â”€ Department Details Dialog â”€â”€ */}
      <Dialog
        open={Boolean(detailDept)}
        onClose={() => setDetailDept(null)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3, maxHeight: '85vh' } }}
      >
        {detailDept && (() => {
          const { color, icon } = getDeptStyle(detailDept.name, detailDept.code);
          const staffCount = detailDept._count?.employees ?? 0;
          return (
            <>
              <DialogTitle sx={{ p: 0 }}>
                <div
                  className="p-5 border-b border-slate-100 dark:border-slate-800"
                  style={{ background: `linear-gradient(135deg, ${color}08 0%, ${color}04 100%)` }}
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="flex items-center justify-center w-11 h-11 rounded-xl"
                        style={{ backgroundColor: `${color}18`, color }}
                      >
                        {icon}
                      </div>
                      <div>
                        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200 leading-tight">{detailDept.name}</h2>
                        <span className="inline-flex mt-1 items-center bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2.5 py-0.5 rounded-full text-xs font-medium">
                          {detailDept.code}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailDept(null)}
                      className="absolute top-4 left-4 rtl:right-4 rtl:left-auto p-1.5 rounded-md text-slate-400 hover:bg-slate-100 dark:bg-slate-800 hover:text-slate-600 dark:text-slate-400 transition-colors"
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <div className="flex gap-5 text-sm text-slate-500 dark:text-slate-400 font-medium">
                    <span className="flex items-center gap-1.5"><Users size={13} />{staffCount} {t('staff')}</span>
                    <span>{t('joiningDate')}: {new Date(detailDept.createdAt).toLocaleDateString('ku', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                  </div>
                </div>
              </DialogTitle>

              <DialogContent sx={{ p: 0 }}>
                {headEmployee && (
                  <div className="px-5 pt-5 pb-3">
                    <p className="text-xs font-bold text-amber-700 uppercase tracking-wide flex items-center gap-1.5 mb-3">
                      <Crown size={13} />{t('departmentHead')}
                    </p>
                    <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-100 rounded-xl">
                      <Avatar src={headEmployee.avatar || undefined} sx={{ width: 44, height: 44, bgcolor: `${color}20`, color, fontWeight: 700 }}>
                        {getInitials(headEmployee.firstName, headEmployee.lastName)}
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{headEmployee.firstName} {headEmployee.lastName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">{headEmployee.jobTitle}</p>
                      </div>
                      <Chip label={t('departmentHead')} size="small" sx={{ fontSize: '0.62rem', fontWeight: 700, bgcolor: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }} />
                    </div>
                  </div>
                )}

                <div className="px-5 pt-3 pb-4">
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wide flex items-center gap-1.5 mb-3">
                    <Users size={13} />{t('employeeList')} ({staffMembers.length})
                  </p>

                  {staffMembers.length === 0 && !headEmployee && (
                    <div className="flex flex-col items-center justify-center py-8 px-4 text-center bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl mt-2">
                      <Users size={30} className="text-slate-300 mb-2" />
                      <p className="text-sm text-slate-400 font-medium">{t('noDataAvailable')}</p>
                    </div>
                  )}

                  <div className="max-h-72 overflow-y-auto">
                    {staffMembers.map((emp, idx) => (
                      <div key={emp.id}>
                        <div className="flex items-center gap-3 py-2.5 px-1.5 rounded-lg hover:bg-slate-50 dark:bg-slate-900 transition-colors">
                          <Avatar src={emp.avatar || undefined} sx={{ width: 38, height: 38, bgcolor: '#f1f5f9', color: '#64748b', fontWeight: 700, fontSize: '0.8rem' }}>
                            {getInitials(emp.firstName, emp.lastName)}
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">{emp.firstName} {emp.lastName}</p>
                            <p className="text-xs text-slate-400 font-medium">{emp.jobTitle}</p>
                          </div>
                          <Chip
                            label={ROLE_LABELS[getRoleName(emp.role)] || getRoleName(emp.role)}
                            size="small"
                            sx={{
                              fontWeight: 600,
                              fontSize: '0.6rem',
                              height: 22,
                              bgcolor: getRoleName(emp.role) === 'DEPT_HEAD' ? '#ede9fe' : '#f1f5f9',
                              color: getRoleName(emp.role) === 'DEPT_HEAD' ? '#6d28d9' : '#475569',
                            }}
                          />
                        </div>
                        {idx < staffMembers.length - 1 && <Divider sx={{ mx: 1.5 }} />}
                      </div>
                    ))}
                  </div>
                </div>
              </DialogContent>

              <DialogActions sx={{ p: 2.5, borderTop: '1px solid #f1f5f9' }}>
                <button
                  type="button"
                  onClick={() => setDetailDept(null)}
                  className="w-full py-2.5 rounded-lg bg-slate-800 text-white text-sm font-bold hover:bg-slate-900 transition-colors"
                >
                  {t('close')}
                </button>
              </DialogActions>
            </>
          );
        })()}
      </Dialog>
    </div>
  );
}
