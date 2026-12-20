import { useCallback, useEffect, useState } from 'react';
import { getAttendanceRecords } from '../services/attendanceService';
import type { AttendanceRecord } from '../types/attendance';

const ATTENDANCE_UPDATED_EVENT = 'tempus:attendance-updated';

export function emitAttendanceUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ATTENDANCE_UPDATED_EVENT));
  }
}

export function useAttendance(workspaceId: string | null) {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(workspaceId));
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!workspaceId) {
      setRecords([]);
      setLoading(false);
      return;
    }

    try {
      const next = await getAttendanceRecords(workspaceId);
      setRecords(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load attendance records.');
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    setLoading(Boolean(workspaceId));
    void refresh();
  }, [workspaceId, refresh]);

  useEffect(() => {
    const handler = () => {
      void refresh();
    };
    window.addEventListener(ATTENDANCE_UPDATED_EVENT, handler);
    return () => window.removeEventListener(ATTENDANCE_UPDATED_EVENT, handler);
  }, [refresh]);

  return { records, loading, error, refresh };
}
