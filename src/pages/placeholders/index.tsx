import {
  BookOpen,
  CalendarDays,
  Clock,
  FileText,
  LayoutDashboard,
  User,
} from 'lucide-react';
import { WorkspacePlaceholderPage } from './WorkspacePlaceholderPage';

export function DashboardPage() {
  return (
    <WorkspacePlaceholderPage
      title="Dashboard"
      description="Overview of your local Tempus workspace."
      cardTitle="Your Local Workspace Is Ready"
      cardBody="Workspace storage, preferences, and backup tools are active in Phase 2. OJT summary KPIs, milestone progress bars, and recent attendance activity will arrive in upcoming phases."
      phaseLabel="Phase 2 Workspace Active"
      Icon={LayoutDashboard}
    />
  );
}

export function TimeLogsPage() {
  return (
    <WorkspacePlaceholderPage
      title="Time Logs"
      description="Daily morning and afternoon attendance records."
      cardTitle="Attendance Logging Arrives in Phase 3+"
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

export function ProfilePage() {
  return (
    <WorkspacePlaceholderPage
      title="Profile"
      description="Student trainee details, host company, and required OJT hours."
      cardTitle="Trainee Onboarding & Profile Arrive in Phase 3+"
      cardBody="Manage your institution, placement details, supervisor info, and mandated OJT target hours locally inside your workspace."
      phaseLabel="Upcoming Phase"
      Icon={User}
    />
  );
}
