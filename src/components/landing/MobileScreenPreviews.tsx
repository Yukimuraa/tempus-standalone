import { BookOpen, Clock, Printer } from 'lucide-react';
import styles from './MobileScreenPreviews.module.css';

function DashboardPreview() {
  return (
    <div className={styles.screen} aria-label="Dashboard mobile preview">
      <div className={styles.headerRow}>
        <div className={styles.headerLeft}>
          <span className={styles.avatar} aria-hidden="true">
            JD
          </span>
          <div>
            <div className={styles.pageTitle}>Dashboard</div>
            <div className={styles.pageSub}>Sample OJT Workspace</div>
          </div>
        </div>
        <span className={styles.pill}>Offline Ready</span>
      </div>

      <div className={styles.kpiGrid}>
        <div className={styles.card}>
          <span className={styles.cardLabel}>Target Hours</span>
          <span className={styles.kpiValue}>600 hrs</span>
          <span className={styles.kpiSub}>Configured</span>
        </div>
        <div className={styles.card}>
          <span className={styles.cardLabel}>Completed</span>
          <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>280 hrs</span>
          <span className={styles.kpiSub}>This week: 40h</span>
        </div>
        <div className={styles.card}>
          <span className={styles.cardLabel}>Remaining</span>
          <span className={styles.kpiValue}>320 hrs</span>
          <span className={styles.kpiSub}>To complete</span>
        </div>
        <div className={styles.card}>
          <span className={styles.cardLabel}>Completion</span>
          <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>46.7%</span>
          <span className={styles.kpiSub}>35 days</span>
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.rowBetween}>
          <span className={styles.cardLabel}>Overall OJT Completion</span>
          <span className={`${styles.cardLabel} ${styles.kpiAccent}`}>46.7%</span>
        </div>
        <div className={styles.progressTrack}>
          <div className={styles.progressFill} style={{ width: '46.7%' }} />
        </div>
        <span className={styles.kpiSub}>280 of 600 hours completed · 40h/week</span>
      </div>

      <div className={styles.card}>
        <div className={styles.rowBetween}>
          <span className={styles.cardLabel} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <BookOpen size={10} aria-hidden="true" />
            Daily Journal
          </span>
          <span className={styles.pill}>Completed</span>
        </div>
        <span className={styles.journalText}>
          Updated responsive layout components and verified local backups.
        </span>
      </div>
    </div>
  );
}

function TimeLogsPreview() {
  return (
    <div className={styles.screen} aria-label="Time Logs mobile preview">
      <div className={styles.headerRow}>
        <div>
          <div className={styles.pageTitle}>Time Logs</div>
          <div className={styles.pageSub}>Daily session attendance</div>
        </div>
      </div>

      <div className={styles.btnRow}>
        <span className={styles.fakeBtn}>
          <Printer size={10} aria-hidden="true" />
          Print PDF
        </span>
        <span className={`${styles.fakeBtn} ${styles.fakeBtnPrimary}`}>
          <Clock size={10} aria-hidden="true" />
          Log Hours
        </span>
      </div>

      <div className={styles.kpiGrid}>
        <div className={styles.card}>
          <span className={styles.cardLabel}>Completed</span>
          <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>280 hrs</span>
        </div>
        <div className={styles.card}>
          <span className={styles.cardLabel}>Remaining</span>
          <span className={styles.kpiValue}>320 hrs</span>
        </div>
      </div>

      {[
        { date: 'Dec 21, 2026', am: '8:00 – 12:00', pm: '1:00 – 5:00', hrs: '8 hrs', task: 'Frontend UI refinement' },
        { date: 'Dec 20, 2026', am: '8:00 – 12:00', pm: '1:00 – 5:00', hrs: '8 hrs', task: 'Calendar & holiday sync' },
        { date: 'Dec 19, 2026', am: '8:00 – 12:00', pm: '1:00 – 5:00', hrs: '8 hrs', task: 'DTTR template export' },
      ].map((row) => (
        <div key={row.date} className={styles.card}>
          <div className={styles.rowBetween}>
            <span className={styles.sessionTime}>{row.date}</span>
            <span className={styles.pill}>{row.hrs}</span>
          </div>
          <div className={styles.sessionLine}>
            <span>AM</span>
            <span className={styles.sessionTime}>{row.am}</span>
          </div>
          <div className={styles.sessionLine}>
            <span>PM</span>
            <span className={styles.sessionTime}>{row.pm}</span>
          </div>
          <span className={styles.kpiSub}>{row.task}</span>
        </div>
      ))}
    </div>
  );
}

function ReportsPreview() {
  const bars = [
    { day: 'W1', pct: 68, hrs: '32h' },
    { day: 'W2', pct: 84, hrs: '40h' },
    { day: 'W3', pct: 84, hrs: '40h' },
    { day: 'W4', pct: 76, hrs: '36h' },
    { day: 'W5', pct: 92, hrs: '40h' },
  ];

  return (
    <div className={styles.screen} aria-label="Reports mobile preview">
      <div>
        <div className={styles.pageTitle}>Reports</div>
        <div className={styles.pageSub}>Weekly &amp; monthly OJT summary</div>
      </div>

      <div className={styles.kpiGrid}>
        <div className={styles.card}>
          <span className={styles.cardLabel}>This Week</span>
          <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>40 hrs</span>
        </div>
        <div className={styles.card}>
          <span className={styles.cardLabel}>Days Logged</span>
          <span className={styles.kpiValue}>35</span>
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.rowBetween}>
          <span className={styles.cardLabel}>Weekly Hours Trend</span>
          <span className={styles.pillMuted}>Last 5 wks</span>
        </div>
        <div className={styles.bars}>
          {bars.map((b) => (
            <div key={b.day} className={styles.barCol}>
              <span className={styles.barLabel}>{b.hrs}</span>
              <div className={styles.barFill} style={{ height: `${b.pct}%` }} />
              <span className={styles.barLabel}>{b.day}</span>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.card}>
        <span className={styles.cardLabel}>Recent Months</span>
        <div className={styles.sessionLine}>
          <span>December 2026</span>
          <span className={styles.sessionTime}>120 hrs</span>
        </div>
        <div className={styles.sessionLine}>
          <span>November 2026</span>
          <span className={styles.sessionTime}>160 hrs</span>
        </div>
      </div>
    </div>
  );
}

function CalendarPreview() {
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const cells = [
    { d: 14, out: false, logged: true },
    { d: 15, out: false, logged: true },
    { d: 16, out: false, logged: true, journal: true },
    { d: 17, out: false, logged: true },
    { d: 18, out: false, logged: true, journal: true },
    { d: 19, out: false },
    { d: 20, out: false },
    { d: 21, out: false, today: true, logged: true, journal: true },
    { d: 22, out: false },
    { d: 23, out: false },
    { d: 24, out: false },
    { d: 25, out: false, holiday: true },
    { d: 26, out: false },
    { d: 27, out: false },
  ];

  return (
    <div className={styles.screen} aria-label="Calendar mobile preview">
      <div className={styles.headerRow}>
        <div>
          <div className={styles.pageTitle}>December 2026</div>
          <div className={styles.pageSub}>Schedule &amp; attendance</div>
        </div>
        <span className={styles.pillMuted}>T</span>
      </div>

      <div className={styles.kpiGrid}>
        <div className={styles.card}>
          <span className={styles.cardLabel}>Days Attended</span>
          <span className={styles.kpiValue}>15</span>
        </div>
        <div className={styles.card}>
          <span className={styles.cardLabel}>Completed Hrs</span>
          <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>120 hrs</span>
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.calGrid}>
          {days.map((d, i) => (
            <span key={`${d}-${i}`} className={styles.calHead}>
              {d}
            </span>
          ))}
          {cells.map((cell) => (
            <div
              key={cell.d}
              className={`${styles.calCell} ${cell.out ? styles.calCellOut : ''} ${
                cell.today ? styles.calCellToday : ''
              }`}
            >
              <div className={styles.rowBetween}>
                <span>{cell.d}</span>
                {cell.today && <span className={styles.kpiAccent} style={{ fontSize: '0.46rem' }}>T</span>}
              </div>
              <div className={styles.calDotRow}>
                {cell.logged && <span className={styles.calDot} />}
                {cell.journal && <span className={`${styles.calDot} ${styles.calDotJournal}`} />}
                {cell.holiday && <span className={`${styles.calDot} ${styles.calDotHoliday}`} />}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.rowBetween}>
          <span className={styles.sessionTime}>Dec 21 · Monday</span>
          <span className={styles.pill}>8 hrs</span>
        </div>
        <span className={styles.kpiSub}>AM 8:00–12:00 · PM 1:00–5:00</span>
        <span className={styles.kpiSub}>Journal: Completed</span>
      </div>
    </div>
  );
}

function JournalPreview() {
  return (
    <div className={styles.screen} aria-label="Daily Journal mobile preview">
      <div>
        <div className={styles.pageTitle}>Daily Journal</div>
        <div className={styles.pageSub}>December 21, 2026</div>
      </div>

      <div className={styles.kpiGrid}>
        <div className={styles.card}>
          <span className={styles.cardLabel}>Total Entries</span>
          <span className={styles.kpiValue}>14</span>
        </div>
        <div className={styles.card}>
          <span className={styles.cardLabel}>Streak</span>
          <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>5 days</span>
        </div>
      </div>

      <div className={styles.rowBetween}>
        <span className={styles.pill}>Completed</span>
        <span className={styles.pillMuted}>Saved</span>
      </div>

      <div className={`${styles.card} ${styles.journalPrimary}`}>
        <span className={styles.cardLabel}>Tasks Performed</span>
        <p className={styles.journalText}>
          Built the responsive calendar header, verified local IndexedDB backups, and reviewed
          DTTR layout spacing with supervisor feedback.
        </p>
      </div>

      <div className={styles.card}>
        <span className={styles.cardLabel}>Learnings</span>
        <p className={styles.journalText}>
          Practiced CSS grid layout constraints and offline-first data validation patterns.
        </p>
      </div>
    </div>
  );
}

export function MobileScreenPreview({ screenKey }: { screenKey: string }) {
  switch (screenKey) {
    case 'time-logs':
      return <TimeLogsPreview />;
    case 'reports':
      return <ReportsPreview />;
    case 'calendar':
      return <CalendarPreview />;
    case 'journal':
      return <JournalPreview />;
    case 'dashboard':
    default:
      return <DashboardPreview />;
  }
}
