import React, { useMemo, useState } from 'react';
import {
  Box, Paper, Typography, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Chip, TextField, InputAdornment, CircularProgress,
  Alert, Tooltip, useMediaQuery, useTheme,
} from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { ScrollText, Search } from 'lucide-react';
import { auditLogsApi, type AuditLogRow } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';

const ACTION_COLOR: Record<string, 'success' | 'warning' | 'error' | 'default'> = {
  CREATE: 'success',
  UPDATE: 'warning',
  DELETE: 'error',
};

function formatTs(iso: string, locale: string) {
  try {
    return new Date(iso).toLocaleString(locale, {
      year:   'numeric',
      month:  'short',
      day:    '2-digit',
      hour:   '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function AuditLogs() {
  const { isRTL } = useLanguage();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [search, setSearch] = useState('');

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['audit-logs'],
    queryFn:  auditLogsApi.list,
  });

  const rows: AuditLogRow[] = useMemo(() => {
    const list = data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) =>
      [r.userName, r.userEmail, r.action, r.entityName, r.ipAddress, r.path]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [data, search]);

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }} dir={isRTL ? 'rtl' : 'ltr'}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
        <ScrollText size={26} color="#6366F1" />
        <Typography variant="h5" sx={{ fontWeight: 700 }}>
          {isRTL ? 'تۆماری چالاکی سیستەم' : 'Audit Logs'}
        </Typography>
      </Box>

      <Paper sx={{ p: 2, mb: 2 }} elevation={0} variant="outlined">
        <TextField
          fullWidth
          size="small"
          placeholder={isRTL ? 'گەڕان (بەکارهێنەر، کردار، IP...)' : 'Search (user, action, IP...)'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={16} />
              </InputAdornment>
            ),
          }}
        />
      </Paper>

      {isLoading && (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 6 }}>
          <CircularProgress />
        </Box>
      )}

      {isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {(error as Error)?.message || (isRTL ? 'هەڵە لە بارکردندا.' : 'Failed to load audit logs.')}
        </Alert>
      )}

      {!isLoading && !isError && (
        <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
          <TableContainer sx={{ maxHeight: { xs: '70vh', md: '75vh' } }}>
            <Table stickyHeader size={isMobile ? 'small' : 'medium'}>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>
                    {isRTL ? 'کات' : 'Timestamp'}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>
                    {isRTL ? 'بەکارهێنەر' : 'User'}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>
                    {isRTL ? 'کردار' : 'Action'}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>
                    {isRTL ? 'پێکهاتە' : 'Entity'}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700, direction: 'ltr' }}>
                    IP
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ py: 6, color: 'text.secondary' }}>
                      {isRTL ? 'هیچ تۆمارێک نییە.' : 'No audit entries.'}
                    </TableCell>
                  </TableRow>
                )}
                {rows.map((r) => {
                  const userLabel = r.userName || r.userEmail || (isRTL ? 'نەناسراو' : 'Unknown');
                  const userSub   = r.userName && r.userEmail ? r.userEmail : null;
                  const entityLabel = r.entityId
                    ? `${r.entityName} · ${r.entityId.slice(0, 8)}…`
                    : r.entityName;
                  return (
                    <TableRow key={r.id} hover>
                      <TableCell sx={{ whiteSpace: 'nowrap', direction: 'ltr', textAlign: isRTL ? 'right' : 'left' }}>
                        {formatTs(r.createdAt, isRTL ? 'ckb' : 'en-GB')}
                      </TableCell>
                      <TableCell>
                        <Box sx={{ lineHeight: 1.2 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {userLabel}
                          </Typography>
                          {userSub && (
                            <Typography variant="caption" color="text.secondary" sx={{ direction: 'ltr', display: 'block' }}>
                              {userSub}
                            </Typography>
                          )}
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={r.action}
                          size="small"
                          color={ACTION_COLOR[r.action] ?? 'default'}
                          sx={{ fontWeight: 700, minWidth: 72 }}
                        />
                      </TableCell>
                      <TableCell>
                        <Tooltip title={r.path || ''} arrow disableHoverListener={!r.path}>
                          <Typography variant="body2" sx={{ fontWeight: 500 }}>
                            {entityLabel}
                          </Typography>
                        </Tooltip>
                      </TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', direction: 'ltr', textAlign: isRTL ? 'right' : 'left' }}>
                        {r.ipAddress || '—'}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}
    </Box>
  );
}
