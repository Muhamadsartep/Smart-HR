import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Grid, Card, CardContent, Button, TextField, MenuItem,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Avatar, Chip, IconButton, Dialog, DialogTitle, DialogContent, DialogActions,
  CircularProgress, Alert, Snackbar, InputAdornment, Divider
} from '@mui/material';
import { ShieldCheck, UserPlus, Trash2, Edit2, Eye, EyeOff } from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../contexts/LanguageContext';
import { employeesApi, departmentsApi, rolesApi } from '../services/api';

interface UserRow {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  roleName: string;
  roleId: string;
  departmentId: string;
  avatar: string;
}

interface RoleOption {
  id: string;
  name: string;
}

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  email: '',
  roleId: '',
  departmentId: '',
  password: '',
};

export default function AccessControl() {
  const { t } = useLanguage();

  const [users, setUsers] = useState<UserRow[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false, message: '', severity: 'success'
  });

  const [open, setOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadData = async () => {
    try {
      setLoading(true);
      const [emps, depts, roleList] = await Promise.all([
        employeesApi.getAll(),
        departmentsApi.getAll(),
        rolesApi.getAll(),
      ]);
      setUsers(emps.map((e: any) => ({
        id: e.id,
        firstName: e.firstName,
        lastName: e.lastName,
        name: `${e.firstName} ${e.lastName}`,
        email: e.email,
        roleName: (e.role?.name ?? ''),
        roleId: (e.role?.id ?? ''),
        departmentId: e.departmentId || '',
        avatar: e.avatar || '',
      })));
      setDepartments(depts);
      setRoles(roleList.map((r: any) => ({ id: r.id, name: r.name })));
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  // ── Open Create ────────────────────────────────
  const handleOpenCreate = () => {
    setEditingUser(null);
    const defaultRole = roles.find(r => r.name === 'STAFF') ?? roles[0];
    setForm({ ...EMPTY_FORM, roleId: defaultRole?.id ?? '' });
    setFormError('');
    setShowPassword(false);
    setOpen(true);
  };

  // ── Open Edit ──────────────────────────────────
  const handleOpenEdit = (user: UserRow) => {
    setEditingUser(user);
    setForm({
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      roleId: user.roleId,
      departmentId: user.departmentId,
      password: '',          // blank = don't change password
    });
    setFormError('');
    setShowPassword(false);
    setOpen(true);
  };

  const handleClose = () => {
    if (!submitting) setOpen(false);
  };

  // ── Submit (Create or Edit) ────────────────────
  const handleSubmit = async () => {
    setFormError('');
    if (!form.firstName.trim() || !form.lastName.trim() || !form.email.trim() || !form.departmentId) {
      setFormError('Name, email and department are required.');
      return;
    }
    if (!editingUser && (!form.password || form.password.length < 6)) {
      setFormError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingUser) {
        // Edit mode — update basic info + role
        const payload: any = {
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim(),
          roleId: form.roleId || undefined,
          departmentId: form.departmentId,
          password: form.password,
        };

        // If the user leaves it blank or too short, delete the password key before sending
        if (!payload.password || payload.password.trim() === '') {
          delete payload.password;
        } else if (payload.password.length < 6) {
          setFormError('Password must be at least 6 characters.');
          setSubmitting(false);
          return;
        }

        await employeesApi.update(editingUser.id, payload);
        showSnackbar('User updated successfully', 'success');
      } else {
        // Create mode — resolve a display name from the selected role
        const selectedRole = roles.find(r => r.id === form.roleId);
        const jobTitle = selectedRole
          ? selectedRole.name.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
          : 'Staff';
        await employeesApi.create({
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim(),
          roleId: form.roleId || undefined,
          departmentId: form.departmentId,
          password: form.password,
          jobTitle,
          joiningDate: new Date().toISOString().split('T')[0],
        });
        showSnackbar('User created successfully', 'success');
      }
      setOpen(false);
      await loadData();
    } catch (err: any) {
      setFormError(err.message || 'Operation failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Delete ─────────────────────────────────────
  const handleDelete = async (user: UserRow) => {
    if (!window.confirm(`Delete user "${user.name}"? This action cannot be undone.`)) return;
    try {
      await employeesApi.delete(user.id);
      setUsers(prev => prev.filter(u => u.id !== user.id));
      showSnackbar('User deleted successfully', 'success');
    } catch (err: any) {
      showSnackbar(err.message || 'Failed to delete user', 'error');
    }
  };

  const showSnackbar = (message: string, severity: 'success' | 'error') => {
    setSnackbar({ open: true, message, severity });
  };

  const isCreateMode = !editingUser;

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Alert severity={snackbar.severity} onClose={() => setSnackbar(s => ({ ...s, open: false }))}>
          {snackbar.message}
        </Alert>
      </Snackbar>

      {/* Header */}
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>{t('accessControl')}</Typography>
          <Typography variant="body1" color="text.secondary">Manage system users, roles, and permissions.</Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<UserPlus size={18} />}
          onClick={handleOpenCreate}
          sx={{ px: 3, py: 1.2 }}
        >
          {t('createUser')}
        </Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Grid container spacing={3}>
        <Grid size={{ xs: 12 }}>
          <Card>
            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                <CircularProgress />
              </Box>
            ) : (
              <TableContainer>
                <Table>
                  <TableHead sx={{ bgcolor: 'grey.50' }}>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 600, color: 'text.secondary', fontSize: 12, textTransform: 'uppercase' }}>User</TableCell>
                      <TableCell sx={{ fontWeight: 600, color: 'text.secondary', fontSize: 12, textTransform: 'uppercase' }}>{t('email')}</TableCell>
                      <TableCell sx={{ fontWeight: 600, color: 'text.secondary', fontSize: 12, textTransform: 'uppercase' }}>{t('role')}</TableCell>
                      <TableCell sx={{ fontWeight: 600, color: 'text.secondary', fontSize: 12, textTransform: 'uppercase' }}>Permissions</TableCell>
                      <TableCell align="right" sx={{ width: 90 }}></TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {users.map((user) => (
                      <TableRow key={user.id} hover>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Avatar src={user.avatar} sx={{ width: 36, height: 36 }} />
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>{user.name}</Typography>
                          </Box>
                        </TableCell>
                        <TableCell sx={{ fontSize: 14, color: 'text.secondary' }}>{user.email}</TableCell>
                        <TableCell>
                          <Chip
                            label={user.roleName.replace(/_/g, ' ')}
                            size="small"
                            color={
                              user.roleName === 'ADMIN' ? 'error' :
                              user.roleName === 'HR_MANAGER' ? 'primary' :
                              user.roleName === 'DEPT_HEAD' ? 'warning' : 'default'
                            }
                            sx={{ fontWeight: 700, fontSize: 10 }}
                          />
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                            <ShieldCheck size={14} color="#64748b" />
                            <Typography variant="caption" color="text.secondary">
                              {user.roleName.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell align="right">
                          <IconButton
                            size="small"
                            title={t('editUser')}
                            onClick={() => handleOpenEdit(user)}
                          >
                            <Edit2 size={16} />
                          </IconButton>
                          <IconButton
                            size="small"
                            color="error"
                            title={t('deleteUser')}
                            onClick={() => handleDelete(user)}
                          >
                            <Trash2 size={16} />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}
                    {users.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5} align="center" sx={{ py: 6, color: 'text.secondary' }}>
                          No users found
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Card>
        </Grid>
      </Grid>

      {/* Create / Edit Dialog */}
      <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>
          {isCreateMode ? t('createUser') : 'Edit User'}
        </DialogTitle>
        <Divider />
        <DialogContent sx={{ pt: 3 }}>
          {formError && (
            <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>
          )}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
            <Box sx={{ display: 'flex', gap: 2 }}>
              <TextField
                fullWidth required
                label={t('firstNameLabel')}
                value={form.firstName}
                onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))}
                disabled={submitting}
              />
              <TextField
                fullWidth required
                label={t('lastNameLabel')}
                value={form.lastName}
                onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))}
                disabled={submitting}
              />
            </Box>
            <TextField
              fullWidth required
              label={t('email')}
              type="email"
              value={form.email}
              onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
              disabled={submitting}
            />
            <TextField
              select fullWidth required
              label={t('department')}
              value={form.departmentId}
              onChange={e => setForm(f => ({ ...f, departmentId: e.target.value }))}
              disabled={submitting}
            >
              {departments.map(d => (
                <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>
              ))}
            </TextField>
            <TextField
              select fullWidth
              label={t('role')}
              value={form.roleId}
              onChange={e => setForm(f => ({ ...f, roleId: e.target.value }))}
              disabled={submitting}
            >
              {roles.map(role => (
                <MenuItem key={role.id} value={role.id}>
                  {role.name.replace(/_/g, ' ')}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              fullWidth
              required={isCreateMode}
              label={isCreateMode ? 'Password' : 'New Password (leave blank to keep current)'}
              type={showPassword ? 'text' : 'password'}
              value={form.password}
              onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
              disabled={submitting}
              helperText={isCreateMode ? 'Minimum 6 characters' : 'Only fill to change the password'}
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
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 3, pt: 1 }}>
          <Button onClick={handleClose} color="inherit" disabled={submitting}>
            {t('cancel')}
          </Button>
          <Button
            variant="contained"
            onClick={handleSubmit}
            disabled={submitting}
            startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : null}
          >
            {submitting
              ? (isCreateMode ? 'Creating…' : 'Saving…')
              : (isCreateMode ? t('createUser') : 'Save Changes')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
