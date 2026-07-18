import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { leavesApi } from '../services/api';

// ── Constants ─────────────────────────────────────────────────────────────────
const PAGE_SIZE = 50;

// ── Types ─────────────────────────────────────────────────────────────────────
export interface LeaveFilters {
  status?: string;
  type?: string;
  startDate?: string;
  endDate?: string;
  departmentId?: string;
}

export interface UseLeavesDataOptions {
  myPage?: number;
  teamPage?: number;
  teamFilters?: LeaveFilters;
}

// ── RBAC helpers ──────────────────────────────────────────────────────────────
function useLeavePermissions() {
  const { user } = useAuth();
  if (!user) return { canApproveHead: false, canApproveHR: false, isHR: false, isDeptHead: false };

  const perms: string[] = user.permissions ?? [];
  const roleName = (user.roleName || '').toUpperCase();

  // HR / Admin: full visibility + final approval
  const isHR =
    user.isTenantAdmin === true ||
    user.isPlatformAdmin === true ||
    ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'TENANT_ADMIN'].includes(roleName) ||
    perms.includes('leave:view_all') ||
    perms.includes('leave:approve');

  // Dept Head: can move PENDING_HEAD → PENDING_HR (or REJECTED)
  const isDeptHead =
    ['DEPT_HEAD', 'DEPARTMENT_HEAD'].includes(roleName) ||
    perms.includes('leave:approve_head');

  const canApproveHead = isDeptHead || isHR;
  const canApproveHR   = isHR;

  return { isHR, isDeptHead, canApproveHead, canApproveHR };
}

// ── Main hook ─────────────────────────────────────────────────────────────────
export function useLeavesData({
  myPage = 0,
  teamPage = 0,
  teamFilters = {},
}: UseLeavesDataOptions = {}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { canApproveHead, canApproveHR, isHR, isDeptHead } = useLeavePermissions();

  // ── Query: my own leaves (always enabled when logged in) ─────────────────
  const myLeavesQuery = useQuery({
    queryKey: ['leaves', 'my', myPage] as const,
    queryFn: () =>
      leavesApi.getAll({
        employeeId: user!.id,
        limit: PAGE_SIZE,
        offset: myPage * PAGE_SIZE,
      }),
    enabled: !!user?.id,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  // ── Query: team / approval queue — RBAC-gated ─────────────────────────────
  // Uses server-side pagination; limit + offset are computed from teamPage.
  const teamLeavesQuery = useQuery({
    queryKey: ['leaves', 'team', teamFilters, teamPage] as const,
    queryFn: () =>
      leavesApi.getAll({
        ...teamFilters,
        limit: PAGE_SIZE,
        offset: teamPage * PAGE_SIZE,
      }),
    enabled: !!user?.id && canApproveHead,
    staleTime: 20_000,
    placeholderData: (prev) => prev,
  });

  // ── Query: stats — RBAC-gated ─────────────────────────────────────────────
  const statsQuery = useQuery({
    queryKey: ['leave-stats'] as const,
    queryFn: () => leavesApi.getStats(),
    enabled: !!user?.id && canApproveHead,
    staleTime: 60_000,
  });

  // ── Query: leave balance (always for current user) ────────────────────────
  const balanceQuery = useQuery({
    queryKey: ['leave-balance', user?.id] as const,
    queryFn: () => leavesApi.getBalance(user!.id),
    enabled: !!user?.id,
    staleTime: 30_000,
  });

  // ── Mutation: submit new leave request ────────────────────────────────────
  const submitMutation = useMutation({
    mutationFn: (data: {
      employeeId: string;
      type: string;
      startDate: string;
      endDate: string;
      reason: string;
    }) => leavesApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leaves'] });
      queryClient.invalidateQueries({ queryKey: ['leave-stats'] });
      queryClient.invalidateQueries({ queryKey: ['leave-balance', user?.id] });
    },
  });

  // ── Mutation: approve / reject (advance ladder) ───────────────────────────
  const decisionMutation = useMutation({
    mutationFn: ({
      leaveId,
      status,
      approvedById,
    }: {
      leaveId: string;
      status: string;
      approvedById?: string;
    }) => leavesApi.updateStatus(leaveId, status, { approvedById }),
    onSuccess: () => {
      // Strictly invalidate all affected query trees — no manual refetch calls
      queryClient.invalidateQueries({ queryKey: ['leaves'] });
      queryClient.invalidateQueries({ queryKey: ['leave-stats'] });
      queryClient.invalidateQueries({ queryKey: ['leave-balance'] });
    },
  });

  // ── Derived views from team leaves ───────────────────────────────────────
  const allTeamLeaves: any[] = teamLeavesQuery.data ?? [];

  const pendingHead = isHR
    ? allTeamLeaves.filter((r) => r.status === 'PENDING_HEAD')
    : allTeamLeaves.filter(
        (r) =>
          r.status === 'PENDING_HEAD' &&
          (isDeptHead && user?.departmentId
            ? r.employee?.departmentId === user.departmentId
            : true),
      );

  const pendingHR = allTeamLeaves.filter((r) => r.status === 'PENDING_HR');

  return {
    // Permissions
    isHR,
    isDeptHead,
    canApproveHead,
    canApproveHR,

    // My leaves
    myLeaves: myLeavesQuery.data ?? [],
    myLeavesLoading: myLeavesQuery.isLoading,

    // Team leaves (server-paginated)
    pendingHead,
    pendingHR,
    teamLeavesLoading: teamLeavesQuery.isLoading,

    // Stats
    stats: statsQuery.data,
    statsLoading: statsQuery.isLoading,

    // Balance
    balance: balanceQuery.data,
    balanceLoading: balanceQuery.isLoading,

    // Mutations
    submitMutation,
    decisionMutation,
  };
}
