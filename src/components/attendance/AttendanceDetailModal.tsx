import { useEffect, useState } from 'react';
import { Pencil, Trash2, X } from 'lucide-react';
import {
  formatAttendanceDate,
  formatDurationCompact,
  formatLocalTime,
  getNormalizedSessions,
} from '../../services/attendanceCalculations';
import { getAttendanceAuditLogs } from '../../services/attendanceService';
import type {
  AttendanceAuditRecord,
  AttendanceRecord,
  AttendanceSession,
} from '../../types/attendance';
import { Button } from '../common/Button';
import styles from './AttendanceComponents.module.css';

interface AttendanceDetailModalProps {
  record: AttendanceRecord | null;
  onClose: () => void;
  onEdit: (record: AttendanceRecord) => void;
  onRequestDelete: (record: AttendanceRecord) => void;
}

function SessionSummaryBlock({ title, session }: { title: string; session: AttendanceSession }) {
  const isCompleted = Boolean(session.timeInAt && session.timeOutAt);
  return (
    <div className={styles.field}>
      <span className={styles.sectionTitle}>{title}</span>
      <div className={styles.infoGrid}>
        <div className={styles.infoTile}>
          <span className={styles.infoLabel}>Time In</span>
          <span className={styles.infoValue}>{formatLocalTime(session.timeInAt)}</span>
        </div>
        <div className={styles.infoTile}>
          <span className={styles.infoLabel}>Time Out</span>
          <span className={styles.infoValue}>{formatLocalTime(session.timeOutAt)}</span>
        </div>
      </div>
      <div className={styles.auditItem}>
        <div className={styles.auditMeta}>
          <span className={styles.infoLabel}>Session Hours</span>
          <span className={styles.infoValue}>
            {isCompleted ? formatDurationCompact(session.workingDurationSeconds) : '—'}
          </span>
        </div>
      </div>
      <div className={styles.auditItem}>
        <span className={styles.infoLabel}>Task Accomplished</span>
        <span className={styles.auditReason}>
          {session.taskAccomplished || 'No task recorded'}
        </span>
      </div>
    </div>
  );
}

export function AttendanceDetailModal({
  record,
  onClose,
  onEdit,
  onRequestDelete,
}: AttendanceDetailModalProps) {
  const [auditLogs, setAuditLogs] = useState<AttendanceAuditRecord[]>([]);

  useEffect(() => {
    if (!record) {
      setAuditLogs([]);
      return;
    }

    let cancelled = false;
    void getAttendanceAuditLogs(record.workspaceId, record.id).then((logs) => {
      if (!cancelled) setAuditLogs(logs);
    });

    return () => {
      cancelled = true;
    };
  }, [record]);

  if (!record) return null;

  const { morning, afternoon } = getNormalizedSessions(record);
  const dailyTotal =
    (morning.timeInAt && morning.timeOutAt ? morning.workingDurationSeconds : 0) +
    (afternoon.timeInAt && afternoon.timeOutAt ? afternoon.workingDurationSeconds : 0);

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="attendance-detail-title"
      onClick={onClose}
    >
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <div className={styles.dialogHeader}>
          <div>
            <h2 id="attendance-detail-title" className={styles.dialogTitle}>
              {formatAttendanceDate(record.date)}
            </h2>
            <p className={styles.dialogSubtitle}>
              Combined daily working hours:{' '}
              <strong>{dailyTotal > 0 ? formatDurationCompact(dailyTotal) : '—'}</strong>
            </p>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close details"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.dialogBody}>
          <SessionSummaryBlock title="Morning Session" session={morning} />
          <SessionSummaryBlock title="Afternoon Session" session={afternoon} />

          {auditLogs.length > 0 && (
            <div className={styles.field}>
              <span className={styles.sectionTitle}>Correction History</span>
              <div className={styles.auditList}>
                {auditLogs.map((log) => (
                  <div key={log.id} className={styles.auditItem}>
                    <div className={styles.auditMeta}>
                      <span>
                        {log.action === 'created_manual' ? 'Recorded Entry' : 'Correction'}
                      </span>
                      <span className={styles.auditTime}>
                        {new Date(log.changedAt).toLocaleString()}
                      </span>
                    </div>
                    <span className={styles.auditReason}>Reason: {log.reason}</span>
                    {log.previousValues && (
                      <span className={styles.auditDiff}>
                        Previous times: {formatLocalTime(log.previousValues.timeInAt)} →{' '}
                        {formatLocalTime(log.previousValues.timeOutAt)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className={styles.dialogFooter}>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onClose();
              onRequestDelete(record);
            }}
          >
            <Trash2 size={14} aria-hidden="true" />
            <span>Delete</span>
          </Button>
          <div className={styles.footerRight}>
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onClose();
                onEdit(record);
              }}
            >
              <Pencil size={14} aria-hidden="true" />
              <span>Edit</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
