import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  Clock,
  GraduationCap,
  Pencil,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { UserAvatar } from '../../components/common/UserAvatar';
import { PageLayout } from '../../components/layout/PageLayout';
import { useAttendance } from '../../hooks/useAttendance';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  calculateAttendanceSummary,
  formatAttendanceDate,
  toLocalDateString,
} from '../../services/attendanceCalculations';
import {
  formatJournalDateHeading,
  getLatestJournalEntry,
  getTasksPreview,
  isJournalEntryEdited,
} from '../../services/journalCalculations';
import { listJournalEntries } from '../../services/journalService';
import { calculateScheduleSummary, formatHours } from '../../services/scheduleCalculations';
import type { JournalEntryRecord } from '../../types/journal';
import styles from './DashboardPage.module.css';

export function DashboardPage() {
  const { workspace, ojtProfile, workingSchedule } = useWorkspace();
  const { records } = useAttendance(workspace?.id ?? null);
  const [journalEntries, setJournalEntries] = useState<JournalEntryRecord[]>([]);

  useEffect(() => {
    if (!workspace) {
      setJournalEntries([]);
      return;
    }
    let active = true;
    void listJournalEntries(workspace.id)
      .then((list) => {
        if (active) setJournalEntries(list);
      })
      .catch(() => {
        if (active) setJournalEntries([]);
      });
    return () => {
      active = false;
    };
  }, [workspace?.id]);

  const today = toLocalDateString();
  const requiredHours = ojtProfile?.requirements.requiredHours ?? 0;

  const summary = useMemo(
    () => calculateAttendanceSummary(records, requiredHours, today),
    [records, requiredHours, today],
  );

  const scheduleSummary = useMemo(
    () => (workingSchedule ? calculateScheduleSummary(workingSchedule.schedule) : null),
    [workingSchedule],
  );

  const latestJournal = useMemo(
    () => getLatestJournalEntry(journalEntries),
    [journalEntries],
  );
  const hasTodayJournal = useMemo(
    () => journalEntries.some((entry) => entry.date === today),
    [journalEntries, today],
  );

  if (!workspace) return null;

  return (
    <PageLayout
      title="Dashboard"
      description={`${formatAttendanceDate(today)} · ${workspace.name}`}
      actions={
        <>
          <Button to="/app/time-logs" variant="primary" size="sm">
            <Clock size={14} aria-hidden="true" />
            <span>Time Logs</span>
          </Button>
          <Button to="/app/profile" variant="secondary" size="sm">
            <Pencil size={14} aria-hidden="true" />
            <span>Edit OJT Details</span>
          </Button>
        </>
      }
    >
      <div className={styles.stack}>
        {/* Identity Summary */}
        <section className={styles.identityCard} aria-label="Student profile">
          <UserAvatar
            src={workspace.avatarDataUrl}
            name={ojtProfile?.academic.studentFullName}
            fallbackName={workspace.name}
            size={44}
          />
          <div className={styles.identityMeta}>
            <span className={styles.identityName}>
              {ojtProfile?.academic.studentFullName?.trim() || workspace.name}
            </span>
            <span className={styles.kpiSub}>
              {ojtProfile?.company.internshipRole
                ? `${ojtProfile.company.internshipRole} · ${ojtProfile.company.companyName}`
                : workspace.name}
            </span>
          </div>
        </section>

        {/* Real Progress KPI Grid */}
        <div className={styles.kpiGrid}>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Target Hours</span>
            <span className={styles.kpiValue}>{requiredHours} hrs</span>
            <span className={styles.kpiSub}>
              {ojtProfile
                ? `${ojtProfile.requirements.startDate} → ${ojtProfile.requirements.expectedCompletionDate}`
                : 'Configured in Profile'}
            </span>
          </div>

          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Completed Hours</span>
            <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>
              {summary.totalCompletedHours} hrs
            </span>
            <span className={styles.kpiSub}>This week: {summary.weeklyCompletedHours} hrs</span>
          </div>

          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Remaining Hours</span>
            <span className={styles.kpiValue}>{summary.remainingHours} hrs</span>
            <span className={styles.kpiSub}>Target minus completed hours</span>
          </div>

          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Completion</span>
            <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>
              {summary.completionPercentage}%
            </span>
            <span className={styles.kpiSub}>
              {summary.attendanceDays}{' '}
              {summary.attendanceDays === 1 ? 'training day' : 'training days'}
            </span>
          </div>
        </div>

        {/* Completion Progress Bar */}
        <section className={styles.progressCard} aria-label="OJT completion progress">
          <div className={styles.progressHeader}>
            <span className={styles.progressTitle}>Overall OJT Completion</span>
            <span className={styles.progressPct}>{summary.completionPercentage}%</span>
          </div>
          <div
            className={styles.progressTrack}
            role="progressbar"
            aria-valuenow={summary.completionPercentage}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={styles.progressFill}
              style={{ width: `${Math.min(100, summary.completionPercentage)}%` }}
            />
          </div>
          <span className={styles.kpiSub}>
            {summary.totalCompletedHours} of {requiredHours} hours completed
            {scheduleSummary?.weeklyWorkingHours !== null && scheduleSummary
              ? ` · Scheduled: ${formatHours(scheduleSummary.weeklyWorkingHours)}/week`
              : ''}
          </span>
        </section>

        {/* Placement Summary */}
        {ojtProfile && (
          <div className={styles.placementGrid}>
            <div className={styles.placementCard}>
              <span className={styles.kpiLabel}>Academic Placement</span>
              <span className={styles.placementValue}>
                <GraduationCap size={16} aria-hidden="true" />
                <span>{ojtProfile.academic.courseProgram}</span>
              </span>
              <span className={styles.kpiSub}>{ojtProfile.academic.schoolName}</span>
            </div>

            <div className={styles.placementCard}>
              <span className={styles.kpiLabel}>Host Organization</span>
              <span className={styles.placementValue}>
                <Building2 size={16} aria-hidden="true" />
                <span>{ojtProfile.company.companyName}</span>
              </span>
              <span className={styles.kpiSub}>
                {ojtProfile.company.internshipRole} · {ojtProfile.company.department}
              </span>
            </div>
          </div>
        )}

        {/* Daily Journal Widget */}
        <section className={styles.journalCard} aria-label="Daily Journal">
          <div className={styles.journalHeader}>
            <div className={styles.journalTitleRow}>
              <BookOpen size={16} aria-hidden="true" className={styles.journalIcon} />
              <span className={styles.progressTitle}>Daily Journal</span>
              {latestJournal && (
                <>
                  <span
                    className={`${styles.journalBadge} ${
                      latestJournal.status === 'completed'
                        ? styles.journalBadgeCompleted
                        : styles.journalBadgeDraft
                    }`}
                  >
                    {latestJournal.status === 'completed' ? 'Completed' : 'Draft'}
                  </span>
                  {isJournalEntryEdited(latestJournal) && (
                    <span className={styles.journalBadgeEdited}>Edited</span>
                  )}
                </>
              )}
            </div>
            {latestJournal && (
              <span className={styles.kpiSub}>
                Latest: {formatJournalDateHeading(latestJournal.date)}
              </span>
            )}
          </div>

          <p className={styles.journalPreview}>
            {latestJournal
              ? getTasksPreview(latestJournal.tasksPerformed, 140)
              : 'Capture your daily OJT tasks, key learnings, challenges, and reflections.'}
          </p>

          <div className={styles.journalActions}>
            {latestJournal ? (
              <Button
                to={`/app/journal?date=${latestJournal.date}`}
                variant={latestJournal.status === 'draft' ? 'accent' : 'secondary'}
                size="sm"
              >
                <BookOpen size={14} aria-hidden="true" />
                <span>
                  {latestJournal.status === 'draft' ? 'Continue Writing' : 'View Journal'}
                </span>
              </Button>
            ) : null}
            {!hasTodayJournal && (
              <Button
                to={`/app/journal?date=${today}`}
                variant={latestJournal ? 'secondary' : 'accent'}
                size="sm"
              >
                <BookOpen size={14} aria-hidden="true" />
                <span>Create Today&apos;s Journal</span>
              </Button>
            )}
          </div>
        </section>
      </div>
    </PageLayout>
  );
}
