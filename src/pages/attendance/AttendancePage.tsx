import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  GraduationCap,
  Pencil,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { AttendanceDetailModal } from '../../components/attendance/AttendanceDetailModal';
import { EditAttendanceModal } from '../../components/attendance/EditAttendanceModal';
import { Button } from '../../components/common/Button';
import { PrintDttrModal } from '../../components/dttr/PrintDttrModal';
import { PageLayout } from '../../components/layout/PageLayout';
import { emitAttendanceUpdated, useAttendance } from '../../hooks/useAttendance';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  calculateAttendanceSummary,
  formatAttendanceDate,
  formatLocalTime,
  getNormalizedSessions,
  secondsToDisplayHours,
} from '../../services/attendanceCalculations';
import { deleteAttendanceRecord } from '../../services/attendanceService';
import { formatHours } from '../../services/scheduleCalculations';
import type { AttendanceRecord } from '../../types/attendance';
import modalStyles from '../../components/attendance/AttendanceComponents.module.css';
import styles from './AttendancePage.module.css';

const PAGE_SIZE = 10;

function getWeekdayName(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return '';
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return dt.toLocaleDateString(undefined, { weekday: 'long' });
}

export function AttendancePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { workspace, ojtProfile, workingSchedule } = useWorkspace();
  const { records, loading, error, refresh } = useAttendance(workspace?.id ?? null);

  const [page, setPage] = useState(1);

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [detailRecord, setDetailRecord] = useState<AttendanceRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get('log') === '1') {
      setEditingRecord(null);
      setLogModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const requiredHours = ojtProfile?.requirements.requiredHours ?? 0;

  const summary = useMemo(
    () => calculateAttendanceSummary(records, requiredHours),
    [records, requiredHours],
  );

  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = records.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  if (!workspace) return null;

  const handleOpenNewLog = () => {
    setEditingRecord(null);
    setLogModalOpen(true);
  };

  const handleOpenEdit = (rec: AttendanceRecord) => {
    setEditingRecord(rec);
    setLogModalOpen(true);
  };

  const handleCloseModal = () => {
    setLogModalOpen(false);
    setEditingRecord(null);
  };

  const handleSaved = () => {
    setLogModalOpen(false);
    setEditingRecord(null);
    setActionError(null);
    emitAttendanceUpdated();
    void refresh();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    setIsDeleting(true);
    try {
      await deleteAttendanceRecord(workspace.id, deleteTarget.id);
      setDeleteTarget(null);
      emitAttendanceUpdated();
      await refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete record.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <PageLayout
      title="Time Logs"
      description="Review your on-the-job training hours and daily session attendance."
      actions={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPrintModalOpen(true)}
          >
            <Printer size={15} aria-hidden="true" />
            <span>Print PDF</span>
          </Button>
          <Button variant="primary" size="sm" onClick={handleOpenNewLog}>
            <Clock size={15} aria-hidden="true" />
            <span>Log Hours</span>
          </Button>
        </div>
      }
    >
      <div className={styles.stack}>
        {/* KPI Strip */}
        <div className={styles.summaryStrip}>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Total Completed OJT Hours</span>
            <span className={`${styles.statValue} ${styles.statAccent}`}>
              {summary.totalCompletedHours} hrs
            </span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Required Target Hours</span>
            <span className={styles.statValue}>{requiredHours} hrs</span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Remaining Hours</span>
            <span className={styles.statValue}>{summary.remainingHours} hrs</span>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>Completion Progress</span>
            <span className={`${styles.statValue} ${styles.statAccent}`}>
              {summary.completionPercentage}%
            </span>
          </div>
        </div>

        {(error || actionError) && (
          <div className={styles.errorBanner} role="alert">
            <AlertTriangle size={17} aria-hidden="true" />
            <span>{actionError ?? error}</span>
          </div>
        )}

        <section className={styles.listCard} aria-labelledby="all-training-records-heading">
          <div
            style={{
              padding: '18px 20px 14px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <h2
              id="all-training-records-heading"
              style={{ fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-primary)' }}
            >
              All Training Records
            </h2>
            <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
              {records.length === 0
                ? 'No records yet. Log your first training session to get started.'
                : `${records.length} ${records.length === 1 ? 'record' : 'records'} total`}
            </span>
          </div>

          {loading ? (
            <div className={styles.emptyState}>
              <p>Loading training records…</p>
            </div>
          ) : records.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>
                <GraduationCap size={24} aria-hidden="true" />
              </div>
              <h3 className={styles.emptyTitle}>No records yet</h3>
              <p>Log your first training session to get started.</p>
              <div style={{ marginTop: 6 }}>
                <Button variant="accent" size="md" onClick={handleOpenNewLog}>
                  Log Your First Hours
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Morning Session</th>
                      <th>Afternoon Session</th>
                      <th>Total Hours</th>
                      <th>Task Accomplished</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginated.map((rec) => {
                      const { morning, afternoon } = getNormalizedSessions(rec);
                      const mSec =
                        morning.timeInAt && morning.timeOutAt ? morning.workingDurationSeconds : 0;
                      const aSec =
                        afternoon.timeInAt && afternoon.timeOutAt
                          ? afternoon.workingDurationSeconds
                          : 0;
                      const dailyWorking = mSec + aSec;
                      const taskSummary = [
                        morning.taskAccomplished ? `AM: ${morning.taskAccomplished}` : '',
                        afternoon.taskAccomplished ? `PM: ${afternoon.taskAccomplished}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <tr key={rec.id}>
                          <td className={styles.dateCell}>
                            <span className={styles.datePrimary}>{rec.date}</span>
                            <span className={styles.dateWeekday}>{getWeekdayName(rec.date)}</span>
                          </td>
                          <td>
                            {morning.timeInAt ? (
                              <>
                                <span className={styles.sessionTimePrimary}>
                                  {formatLocalTime(morning.timeInAt)} –{' '}
                                  {morning.timeOutAt ? formatLocalTime(morning.timeOutAt) : 'Active'}
                                </span>
                                <span className={styles.sessionHoursRendered}>
                                  {formatHours(secondsToDisplayHours(mSec))} rendered
                                </span>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            {afternoon.timeInAt ? (
                              <>
                                <span className={styles.sessionTimePrimary}>
                                  {formatLocalTime(afternoon.timeInAt)} –{' '}
                                  {afternoon.timeOutAt
                                    ? formatLocalTime(afternoon.timeOutAt)
                                    : 'Active'}
                                </span>
                                <span className={styles.sessionHoursRendered}>
                                  {formatHours(secondsToDisplayHours(aSec))} rendered
                                </span>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <span className={styles.totalHoursPill}>
                              {formatHours(secondsToDisplayHours(dailyWorking))}
                            </span>
                          </td>
                          <td>
                            <div className={styles.notesPreview}>{taskSummary || '—'}</div>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div className={styles.rowActions}>
                              <button
                                type="button"
                                className={styles.actionTextBtn}
                                aria-label={`View record for ${rec.date}`}
                                onClick={() => setDetailRecord(rec)}
                              >
                                <Search size={14} aria-hidden="true" />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                className={styles.actionTextBtn}
                                aria-label={`Edit record for ${rec.date}`}
                                onClick={() => handleOpenEdit(rec)}
                              >
                                <Pencil size={14} aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                className={`${styles.actionTextBtn} ${styles.actionTextBtnDanger}`}
                                aria-label={`Delete record for ${rec.date}`}
                                onClick={() => setDeleteTarget(rec)}
                              >
                                <X size={14} aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className={styles.pagination}>
                  <span>
                    Page {currentPage} of {totalPages} ({records.length} records)
                  </span>
                  <div className={styles.pageButtons}>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <EditAttendanceModal
        isOpen={logModalOpen}
        record={editingRecord}
        workspaceId={workspace.id}
        schedule={workingSchedule?.schedule ?? null}
        onClose={handleCloseModal}
        onSaved={handleSaved}
      />

      <PrintDttrModal
        isOpen={printModalOpen}
        workspaceId={workspace.id}
        profile={ojtProfile}
        workingSchedule={workingSchedule?.schedule ?? null}
        records={records}
        onClose={() => setPrintModalOpen(false)}
      />

      <AttendanceDetailModal
        record={detailRecord}
        onClose={() => setDetailRecord(null)}
        onEdit={(rec) => handleOpenEdit(rec)}
        onRequestDelete={(rec) => setDeleteTarget(rec)}
      />

      {deleteTarget && (
        <div
          className={modalStyles.overlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-record-title"
          onClick={() => {
            if (!isDeleting) setDeleteTarget(null);
          }}
        >
          <div
            className={modalStyles.dialog}
            style={{ maxWidth: 420 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={modalStyles.dialogHeader}>
              <h2 id="delete-record-title" className={modalStyles.dialogTitle}>
                Delete Training Record?
              </h2>
              <button
                type="button"
                className={modalStyles.closeBtn}
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                aria-label="Cancel deletion"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className={modalStyles.dialogBody}>
              <p style={{ fontSize: '0.91rem', lineHeight: 1.55, color: 'var(--text-secondary)' }}>
                This will permanently remove the training record for{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {formatAttendanceDate(deleteTarget.date)}
                </strong>{' '}
                and its associated correction history from this device. Your dashboard totals will
                update immediately.
              </p>
            </div>
            <div className={modalStyles.dialogFooter}>
              <div className={modalStyles.footerRight}>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isDeleting}
                  onClick={() => setDeleteTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isDeleting}
                  onClick={() => void handleConfirmDelete()}
                >
                  {isDeleting ? 'Deleting…' : 'Delete Record'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </PageLayout>
  );
}
