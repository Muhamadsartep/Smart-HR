import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { leavesApi } from '../services/api';
import { useAuth } from './AuthContext';

export type LeaveStatus = 'PENDING_HEAD' | 'PENDING_HR' | 'APPROVED' | 'REJECTED';
export type LeaveType = 'ANNUAL' | 'SICK' | 'MATERNITY' | 'EMERGENCY' | 'UNPAID' | 'HOURLY';

export interface DbLeave {
  id: string;
  employeeId: string;
  employee: {
    id: string;
    firstName: string;
    lastName: string;
    employeeId: string;
    jobTitle: string;
    avatar: string | null;
    department: { name: string };
  };
  type: LeaveType;
  startDate: string;
  endDate: string;
  status: LeaveStatus;
  reason: string;
  comments: string | null;
  approvedById: string | null;
  createdAt: string;
  isHourly?: boolean;
  durationHours?: number;
}

interface LeaveContextType {
  leaveRequests: DbLeave[];
  loading: boolean;
  refresh: () => Promise<void>;
  addLeaveRequest: (data: {
    employeeId: string;
    type: string;
    startDate: string;
    endDate: string;
    reason: string;
  }) => Promise<void>;
  updateLeaveStatus: (id: string, status: LeaveStatus, opts?: { approvedById?: string; comments?: string }) => Promise<void>;
}

const LeaveContext = createContext<LeaveContextType | undefined>(undefined);

export function LeaveProvider({ children }: { children: ReactNode }) {
  const [leaveRequests, setLeaveRequests] = useState<DbLeave[]>([]);
  const [loading, setLoading] = useState(true);
  const { isAuthenticated } = useAuth();

  const refresh = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await leavesApi.getAll();
      setLeaveRequests(data);
    } catch (err) {
      console.error('LeaveContext: failed to fetch leaves', err);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const addLeaveRequest = useCallback(async (data: {
    employeeId: string;
    type: string;
    startDate: string;
    endDate: string;
    reason: string;
  }) => {
    await leavesApi.create(data);
    await refresh();
  }, [refresh]);

  const updateLeaveStatus = useCallback(async (
    id: string,
    status: LeaveStatus,
    opts?: { approvedById?: string; comments?: string }
  ) => {
    await leavesApi.updateStatus(id, status, opts);
    await refresh();
  }, [refresh]);

  return (
    <LeaveContext.Provider value={{ leaveRequests, loading, refresh, addLeaveRequest, updateLeaveStatus }}>
      {children}
    </LeaveContext.Provider>
  );
}

export function useLeave() {
  const context = useContext(LeaveContext);
  if (context === undefined) {
    throw new Error('useLeave must be used within a LeaveProvider');
  }
  return context;
}
