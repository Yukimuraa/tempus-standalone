import { BookOpen, CalendarDays, FileText } from 'lucide-react';
import { WorkspacePlaceholderPage } from './WorkspacePlaceholderPage';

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
      cardBody="Your monthly attendance heatmap, scheduled shift days, and day-level log drill-downs will appear here in a later phase."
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
