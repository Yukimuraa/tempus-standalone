import {
  BookOpen,
  CalendarCheck2,
  Clock,
  Printer,
  Sparkles,
  TrendingUp,
  WifiOff,
} from 'lucide-react';
import styles from './FeaturesSection.module.css';

const FEATURES = [
  {
    title: 'OJT Hours Tracking',
    badge: 'Core Engine',
    description:
      'Log and calculate cumulative hours rendered toward your required internship hours with minute-level precision.',
    Icon: Clock,
  },
  {
    title: 'Attendance Management',
    badge: 'Two-Session',
    description:
      'Organize morning and afternoon shifts, lunch breaks, and weekend or holiday notes in one consistent timeline.',
    Icon: CalendarCheck2,
  },
  {
    title: 'DTTR Generation',
    badge: 'Print-Ready',
    description:
      'Prepare clean Daily Time and Tasks Records formatted for official submission and supervisor verification.',
    Icon: Printer,
  },
  {
    title: 'Daily Journal',
    badge: 'Structured Notes',
    description:
      'Capture daily tasks, skills learned, and training milestones alongside your recorded attendance entries.',
    Icon: BookOpen,
  },
  {
    title: 'Progress Reports',
    badge: 'Clear Insights',
    description:
      'Review completed vs. remaining hours, key percentage milestones, and target completion pacing at a glance.',
    Icon: TrendingUp,
  },
  {
    title: 'Offline Access',
    badge: 'Local-First',
    description:
      'Built as an installable Progressive Web App with local IndexedDB storage designed for reliable on-device access.',
    Icon: WifiOff,
  },
];

export function FeaturesSection() {
  return (
    <section id="features" className={styles.section}>
      <div className="tempus-container">
        <div className={`${styles.header} tempus-reveal`}>
          <div className="tempus-badge-pill">
            <Sparkles size={14} aria-hidden="true" />
            <span>Comprehensive Toolkit</span>
          </div>
          <h2 className="tempus-section-title">Everything You Need to Master Your OJT</h2>
          <p className="tempus-lead-text">
            Designed around the real workflow of student interns — keeping hours, daily records,
            and report preparation clear and dependable.
          </p>
        </div>

        <div className={styles.grid}>
          {FEATURES.map(({ title, badge, description, Icon }, index) => (
            <article
              key={title}
              className={`${styles.card} tempus-reveal tempus-delay-${(index % 3) + 1}`}
            >
              <div className={styles.cardTop}>
                <div className={styles.iconBox}>
                  <Icon size={24} aria-hidden="true" />
                </div>
                <span className={styles.badge}>{badge}</span>
              </div>
              <div className={styles.cardBody}>
                <h3 className={styles.cardTitle}>{title}</h3>
                <p className={styles.cardText}>{description}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
