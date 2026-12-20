import { CalendarClock, FolderCog, Printer, Sparkles } from 'lucide-react';
import styles from './HowItWorksSection.module.css';

const STEPS = [
  {
    step: '01',
    label: 'Step 1: Setup',
    title: 'Set up your OJT workspace.',
    description:
      'Initialize a personal local workspace with your required training hours, placement details, and preferred daily shift schedule.',
    Icon: FolderCog,
  },
  {
    step: '02',
    label: 'Step 2: Routine',
    title: 'Record your attendance and progress.',
    description:
      'Log arrival and departure times across morning and afternoon sessions while documenting daily tasks and journal reflections.',
    Icon: CalendarClock,
  },
  {
    step: '03',
    label: 'Step 3: Reporting',
    title: 'Generate and print your reports.',
    description:
      'Monitor your milestone progress and organize clean Daily Time and Tasks Records when it is time to submit your documentation.',
    Icon: Printer,
  },
];

export function HowItWorksSection() {
  return (
    <section id="how-it-works" className={styles.section}>
      <div className="tempus-container">
        <div className={`${styles.header} tempus-reveal`}>
          <div className="tempus-badge-pill">
            <Sparkles size={14} aria-hidden="true" />
            <span>Simple 3-Step Workflow</span>
          </div>
          <h2 className="tempus-section-title">How Tempus Works</h2>
          <p className="tempus-lead-text">
            No scattered spreadsheets or misplaced slips. Move smoothly from setup to daily logs
            and submission-ready records.
          </p>
        </div>

        <div className={styles.grid}>
          {STEPS.map(({ step, label, title, description, Icon }, idx) => (
            <article
              key={step}
              className={`${styles.card} tempus-reveal tempus-delay-${idx + 1}`}
            >
              <div className={styles.top}>
                <div className={styles.iconBox}>
                  <Icon size={24} aria-hidden="true" />
                </div>
                <span className={styles.stepNum}>{step}</span>
              </div>
              <div className={styles.content}>
                <span className={styles.stepLabel}>{label}</span>
                <h3 className={styles.title}>{title}</h3>
                <p className={styles.description}>{description}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
