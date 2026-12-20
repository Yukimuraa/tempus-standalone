import { useMemo } from 'react';
import {
  Building2,
  Clock,
  GraduationCap,
  Pencil,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { PageLayout } from '../../components/layout/PageLayout';
import { useAttendance } from '../../hooks/useAttendance';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  calculateAttendanceSummary,
  formatAttendanceDate,
  toLocalDateString,
} from '../../services/attendanceCalculations';
import { calculateScheduleSummary, formatHours } from '../../services/scheduleCalculations';
import styles from './DashboardPage.module.css';

export function DashboardPage() {
  const { workspace, ojtProfile, workingSchedule } = useWorkspace();
  const { records } = useAttendance(workspace?.id ?? null);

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
      </div>
    </PageLayout>
  );
}
