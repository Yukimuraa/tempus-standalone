import { useMemo } from 'react';
import { BarChart3, Clock } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { PageLayout } from '../../components/layout/PageLayout';
import { useAttendance } from '../../hooks/useAttendance';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  calculateAttendanceSummary,
  getNormalizedSessions,
  secondsToDisplayHours,
} from '../../services/attendanceCalculations';
import { formatHours } from '../../services/scheduleCalculations';
import styles from './ReportsPage.module.css';

interface MonthlyReportRow {
  monthKey: string;
  monthLabel: string;
  daysLogged: number;
  morningSeconds: number;
  afternoonSeconds: number;
  totalSeconds: number;
}

function formatMonthLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  return dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function ReportsPage() {
  const { workspace, ojtProfile } = useWorkspace();
  const { records, loading } = useAttendance(workspace?.id ?? null);

  const requiredHours = ojtProfile?.requirements.requiredHours ?? 0;

  const summary = useMemo(
    () => calculateAttendanceSummary(records, requiredHours),
    [records, requiredHours],
  );

  const monthlyRows = useMemo<MonthlyReportRow[]>(() => {
    const byMonth = new Map<string, MonthlyReportRow>();

    for (const rec of records) {
      const monthKey = rec.date.slice(0, 7);
      const { morning, afternoon } = getNormalizedSessions(rec);
      const mSec =
        morning.timeInAt && morning.timeOutAt ? Math.max(0, morning.workingDurationSeconds) : 0;
      const aSec =
        afternoon.timeInAt && afternoon.timeOutAt
          ? Math.max(0, afternoon.workingDurationSeconds)
          : 0;

      const existing = byMonth.get(monthKey) ?? {
        monthKey,
        monthLabel: formatMonthLabel(monthKey),
        daysLogged: 0,
        morningSeconds: 0,
        afternoonSeconds: 0,
        totalSeconds: 0,
      };
      existing.daysLogged += 1;
      existing.morningSeconds += mSec;
      existing.afternoonSeconds += aSec;
      existing.totalSeconds += mSec + aSec;
      byMonth.set(monthKey, existing);
    }

    return Array.from(byMonth.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [records]);

  if (!workspace) return null;

  return (
    <PageLayout
      title="Reports"
      description="Track your OJT progress, monthly hours, and training summary."
    >
      <div className={styles.stack}>
        {/* KPI Summary */}
        <div className={styles.kpiGrid}>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Completed OJT Hours</span>
            <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>
              {summary.totalCompletedHours} hrs
            </span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Required Target Hours</span>
            <span className={styles.kpiValue}>{requiredHours} hrs</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Remaining Hours</span>
            <span className={styles.kpiValue}>{summary.remainingHours} hrs</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Completion Progress</span>
            <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>
              {summary.completionPercentage}%
            </span>
          </div>
        </div>

        {/* Overall OJT Progress */}
        <section className={styles.card} aria-labelledby="reports-progress-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="reports-progress-heading" className={styles.cardTitle}>
                Overall OJT Completion
              </h2>
              <p className={styles.cardDesc}>
                Based on completed Morning and Afternoon sessions saved in this workspace.
              </p>
            </div>
            <span className={styles.hoursPill}>{summary.completionPercentage}%</span>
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
              style={{ width: `${Math.min(100, Math.max(0, summary.completionPercentage))}%` }}
            />
          </div>
          <div className={styles.progressMeta}>
            <span>{summary.totalCompletedHours} hrs completed</span>
            <span>{records.length} training {records.length === 1 ? 'day' : 'days'} recorded</span>
          </div>
        </section>

        {/* Monthly Hours Breakdown */}
        <section className={styles.card} aria-labelledby="monthly-breakdown-heading">
          <div>
            <h2 id="monthly-breakdown-heading" className={styles.cardTitle}>
              Monthly Hours Breakdown
            </h2>
            <p className={styles.cardDesc}>
              Completed training hours grouped by month. Incomplete sessions are excluded.
            </p>
          </div>

          {loading ? (
            <div className={styles.emptyState}>Loading reports…</div>
          ) : monthlyRows.length === 0 ? (
            <div className={styles.emptyState}>
              <BarChart3 size={28} aria-hidden="true" />
              <h3 className={styles.emptyTitle}>No training data yet</h3>
              <p>Log your training hours in Time Logs to view monthly progress reports.</p>
              <div style={{ marginTop: 6 }}>
                <Button to="/app/time-logs" variant="accent" size="sm">
                  <Clock size={14} aria-hidden="true" />
                  <span>Go to Time Logs</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Days Logged</th>
                    <th>Morning Hours</th>
                    <th>Afternoon Hours</th>
                    <th>Total Hours</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyRows.map((row) => (
                    <tr key={row.monthKey}>
                      <td>
                        <strong>{row.monthLabel}</strong>
                      </td>
                      <td>{row.daysLogged}</td>
                      <td>{formatHours(secondsToDisplayHours(row.morningSeconds))}</td>
                      <td>{formatHours(secondsToDisplayHours(row.afternoonSeconds))}</td>
                      <td>
                        <span className={styles.hoursPill}>
                          {formatHours(secondsToDisplayHours(row.totalSeconds))}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className={styles.noteBanner}>
          <span>
            Need to generate or print your Daily Time &amp; Tasks Record (DTTR)? Use{' '}
            <strong>Print PDF</strong> inside Time Logs.
          </span>
          <Button to="/app/time-logs" variant="secondary" size="sm">
            Open Time Logs
          </Button>
        </div>
      </div>
    </PageLayout>
  );
}
