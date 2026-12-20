import { CheckCircle2, Clock, FileText, Hourglass, TrendingUp } from 'lucide-react';
import styles from './DashboardMockup.module.css';

const SAMPLE_ROWS = [
  { label: 'Morning & Afternoon Shift', tag: 'Sample Entry', hours: '8.0h', short: false },
  { label: 'Workshop & Task Notes', tag: 'Sample Entry', hours: '8.0h', short: true },
  { label: 'Weekly Review Session', tag: 'Sample Entry', hours: '6.0h', short: false },
];

export function DashboardMockup() {
  return (
    <figure className={styles.mockup} aria-label="Tempus dashboard design preview mockup">
      <div className={styles.chrome}>
        <div className={styles.windowDots} aria-hidden="true">
          <span className={`${styles.dot} ${styles.dotRed}`} />
          <span className={`${styles.dot} ${styles.dotAmber}`} />
          <span className={`${styles.dot} ${styles.dotGreen}`} />
        </div>
        <div className={styles.addressBar}>
          <span className={styles.liveDot} aria-hidden="true" />
          <span>tempus / workspace preview</span>
        </div>
        <span className={styles.previewTag}>Mockup</span>
      </div>

      <div className={styles.body}>
        <div className={styles.profileBar}>
          <div className={styles.profileIdentity}>
            <div className={styles.avatar} aria-hidden="true">
              ST
            </div>
            <div>
              <div className={styles.nameRow}>
                <span className={styles.traineeName}>Student Trainee</span>
                <span className={styles.statusPill}>Local Workspace</span>
              </div>
              <p className={styles.roleText}>Design preview · Illustrative layout</p>
            </div>
          </div>
          <div className={styles.reportBadge}>
            <FileText size={14} aria-hidden="true" />
            <span>DTTR Layout</span>
          </div>
        </div>

        <div className={styles.metricsGrid}>
          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>
              <Clock size={12} aria-hidden="true" />
              Required
            </span>
            <span className={styles.metricValue}>
              600 <span className={styles.metricUnit}>hrs</span>
            </span>
          </div>

          <div className={`${styles.metricCard} ${styles.metricCardAccent}`}>
            <span className={`${styles.metricLabel} ${styles.metricLabelAccent}`}>
              <CheckCircle2 size={12} aria-hidden="true" />
              Rendered
            </span>
            <span className={`${styles.metricValue} ${styles.metricValueAccent}`}>
              184 <span className={styles.metricUnit}>hrs</span>
            </span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>
              <Hourglass size={12} aria-hidden="true" />
              Remaining
            </span>
            <span className={styles.metricValue}>
              416 <span className={styles.metricUnit}>hrs</span>
            </span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>
              <TrendingUp size={12} aria-hidden="true" />
              Progress
            </span>
            <span className={`${styles.metricValue} ${styles.metricValueAccent}`}>31%</span>
          </div>
        </div>

        <div className={styles.progressBlock}>
          <div className={styles.progressHeader}>
            <span className={styles.progressTitle}>Requirement Progress</span>
            <span className={styles.progressValue}>Illustrative Example</span>
          </div>
          <div className={styles.progressTrack} aria-hidden="true">
            <div className={styles.progressFill} />
          </div>
        </div>

        <div className={styles.logsBlock}>
          <div className={styles.logsHeader}>
            <span className={styles.logsTitle}>Recent Attendance Entries</span>
            <span className={styles.logsSubtitle}>Stored on device</span>
          </div>

          {SAMPLE_ROWS.map((row) => (
            <div key={row.label} className={styles.logRow}>
              <div className={styles.logLeft}>
                <span className={styles.logDot} aria-hidden="true" />
                <div className={styles.logText}>
                  <div className={styles.logMeta}>
                    <span className={styles.logLabel}>{row.label}</span>
                    <span className={styles.logTag}>{row.tag}</span>
                  </div>
                  <div
                    className={`${styles.skeletonBar} ${row.short ? styles.skeletonBarShort : ''}`}
                    aria-hidden="true"
                  />
                </div>
              </div>
              <span className={styles.logHours}>{row.hours}</span>
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}
