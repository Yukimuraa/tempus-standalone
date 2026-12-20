import {
  BookOpen,
  Building2,
  CalendarDays,
  Clock,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Pencil,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { PageLayout } from '../../components/layout/PageLayout';
import { useWorkspace } from '../../hooks/useWorkspace';
import { calculateScheduleSummary, formatHours } from '../../services/scheduleCalculations';
import { WorkspacePlaceholderPage } from './WorkspacePlaceholderPage';
import styles from './PlaceholderPages.module.css';

export function DashboardPage() {
  const { workspace, ojtProfile, workingSchedule } = useWorkspace();
  const scheduleSummary = workingSchedule
    ? calculateScheduleSummary(workingSchedule.schedule)
    : null;

  return (
    <PageLayout
      title="Dashboard"
      description={
        workspace ? `Local workspace: ${workspace.name}` : 'Overview of your local Tempus workspace.'
      }
      actions={
        <Button to="/app/profile" variant="secondary" size="sm">
          <Pencil size={14} aria-hidden="true" />
          <span>Edit OJT Details</span>
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {ojtProfile && workingSchedule && scheduleSummary ? (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 14,
              }}
            >
              <section className={styles.card} style={{ padding: 20, gap: 8 }}>
                <span
                  style={{
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-muted)',
                  }}
                >
                  Target OJT Hours
                </span>
                <span style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {ojtProfile.requirements.requiredHours} hrs
                </span>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {ojtProfile.requirements.startDate} → {ojtProfile.requirements.expectedCompletionDate}
                </span>
              </section>

              <section className={styles.card} style={{ padding: 20, gap: 8 }}>
                <span
                  style={{
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-muted)',
                  }}
                >
                  Working Schedule
                </span>
                <span
                  style={{
                    fontSize: '1.35rem',
                    fontWeight: 800,
                    color: 'var(--accent-text)',
                    textTransform: 'capitalize',
                  }}
                >
                  {workingSchedule.schedule.scheduleType}
                </span>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {scheduleSummary.workingDaysCount} working days/week
                  {scheduleSummary.weeklyWorkingHours !== null
                    ? ` · ${formatHours(scheduleSummary.weeklyWorkingHours)}/week`
                    : ''}
                </span>
              </section>

              <section className={styles.card} style={{ padding: 20, gap: 8 }}>
                <span
                  style={{
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-muted)',
                  }}
                >
                  Academic Placement
                </span>
                <span style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <GraduationCap size={16} aria-hidden="true" style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <span>{ojtProfile.academic.courseProgram}</span>
                </span>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {ojtProfile.academic.schoolName}
                </span>
              </section>

              <section className={styles.card} style={{ padding: 20, gap: 8 }}>
                <span
                  style={{
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-muted)',
                  }}
                >
                  Host Organization
                </span>
                <span style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Building2 size={16} aria-hidden="true" style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <span>{ojtProfile.company.companyName}</span>
                </span>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {ojtProfile.company.internshipRole} · {ojtProfile.company.department}
                </span>
              </section>
            </div>

            <section className={styles.card}>
              <div className={styles.iconBox}>
                <LayoutDashboard size={24} aria-hidden="true" />
              </div>
              <span className={styles.phaseBadge}>Phase 3 Onboarding Complete</span>
              <h2 className={styles.heading}>Ready for Attendance Tracking</h2>
              <p className={styles.body}>
                Your OJT requirements, working schedule, academic details, and host company
                placement are saved locally. Daily time-in/time-out logging and live rendered-hours
                progress tracking will arrive in the next phase.
              </p>
            </section>
          </>
        ) : (
          <section className={styles.card}>
            <div className={styles.iconBox}>
              <LayoutDashboard size={24} aria-hidden="true" />
            </div>
            <span className={styles.phaseBadge}>Phase 3 Workspace</span>
            <h2 className={styles.heading}>Your Local Workspace Is Ready</h2>
            <p className={styles.body}>
              Workspace storage, preferences, and onboarding configuration are active.
            </p>
          </section>
        )}
      </div>
    </PageLayout>
  );
}

export function TimeLogsPage() {
  return (
    <WorkspacePlaceholderPage
      title="Time Logs"
      description="Daily morning and afternoon attendance records."
      cardTitle="Attendance Logging Arrives in the Next Phase"
      cardBody="Session entry forms, minute-accurate duration calculations, filtering, and editing will be added in a later phase."
      phaseLabel="Upcoming Phase"
      Icon={Clock}
    />
  );
}

export function ReportsPage() {
  return (
    <WorkspacePlaceholderPage
      title="Reports & DTTR"
      description="Generate printable Daily Time and Tasks Records and progress summaries."
      cardTitle="DTTR Generation Reserved for a Later Phase"
      cardBody="Client-side PDF generation (pdf-lib / pdfjs-dist), paper-size templates, and print previews will be integrated here in the dedicated DTTR phase."
      phaseLabel="Upcoming Phase"
      Icon={FileText}
    />
  );
}

export function CalendarPage() {
  return (
    <WorkspacePlaceholderPage
      title="Calendar"
      description="Monthly view of attendance entries, holidays, and schedule targets."
      cardTitle="Calendar View Planned for a Later Phase"
      cardBody="Your monthly attendance heatmap, scheduled shift days, and day-level log drill-downs will appear here once attendance data is active."
      phaseLabel="Upcoming Phase"
      Icon={CalendarDays}
    />
  );
}

export function JournalPage() {
  return (
    <WorkspacePlaceholderPage
      title="Daily Journal"
      description="Structured task notes, learnings, and internship reflections."
      cardTitle="Daily Journal Planned for a Later Phase"
      cardBody="Capture richer task descriptions, weekly reflections, and categorized training accomplishments directly on your device."
      phaseLabel="Upcoming Phase"
      Icon={BookOpen}
    />
  );
}
