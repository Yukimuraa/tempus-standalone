import {
  BookOpen,
  CalendarDays,
  Clock,
  FileText,
  LayoutDashboard,
  User,
} from 'lucide-react';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { PageLayout } from '../../components/layout/PageLayout';
import { useWorkspace } from '../../hooks/useWorkspace';
import { WorkspacePlaceholderPage } from './WorkspacePlaceholderPage';
import styles from './PlaceholderPages.module.css';

export function DashboardPage() {
  return (
    <WorkspacePlaceholderPage
      title="Dashboard"
      description="Overview of your local OJT workspace and rendered hours."
      cardTitle="Dashboard Overview Coming in Phase 2"
      cardBody="This shell is connected to your local IndexedDB workspace detection layer. Summary KPIs, milestone progress bars, and recent attendance activity will be implemented in later phases without sample data."
      Icon={LayoutDashboard}
    />
  );
}

export function TimeLogsPage() {
  return (
    <WorkspacePlaceholderPage
      title="Time Logs"
      description="Daily morning and afternoon attendance records."
      cardTitle="Attendance Logging Arrives in Phase 2"
      cardBody="Session entry forms, minute-accurate duration calculations, filtering, and editing will live here once the local attendance tables are added to Dexie.js."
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
      Icon={BookOpen}
    />
  );
}

export function ProfilePage() {
  return (
    <WorkspacePlaceholderPage
      title="Profile"
      description="Student trainee details, host company, and required OJT hours."
      cardTitle="Trainee Profile Arrives in Phase 2"
      cardBody="Manage your institution, placement details, supervisor info, and mandated OJT target hours locally inside your workspace."
      Icon={User}
    />
  );
}

export function SettingsPage() {
  const { workspace } = useWorkspace();

  return (
    <PageLayout
      title="Settings"
      description="Configure theme preferences and review local workspace details."
    >
      <div className={styles.settingsStack}>
        <section className={styles.settingCard} aria-labelledby="theme-settings-heading">
          <div className={styles.settingInfo}>
            <h2 id="theme-settings-heading" className={styles.settingTitle}>
              Appearance &amp; Theme
            </h2>
            <p className={styles.settingDesc}>
              Choose Light, Dark, or follow your device’s System appearance preference. Saved
              automatically in this browser.
            </p>
          </div>
          <ThemeToggle variant="segmented" />
        </section>

        <section className={styles.settingCard} aria-labelledby="workspace-settings-heading">
          <div className={styles.settingInfo}>
            <h2 id="workspace-settings-heading" className={styles.settingTitle}>
              Local Workspace Storage
            </h2>
            <p className={styles.settingDesc}>
              {workspace
                ? `Active workspace: "${workspace.name}" (Schema v${workspace.schemaVersion}). Stored locally via IndexedDB.`
                : 'No active workspace loaded.'}
            </p>
          </div>
          <span className={styles.phaseBadge}>Phase 1 Read-Only</span>
        </section>

        <section className={styles.settingCard} aria-labelledby="backup-settings-heading">
          <div className={styles.settingInfo}>
            <h2 id="backup-settings-heading" className={styles.settingTitle}>
              Backup &amp; Restore
            </h2>
            <p className={styles.settingDesc}>
              Manual backup file export, integrity checks, and safe restore tools will be added in
              a later phase.
            </p>
          </div>
          <span className={styles.phaseBadge}>Upcoming Phase</span>
        </section>
      </div>
    </PageLayout>
  );
}
