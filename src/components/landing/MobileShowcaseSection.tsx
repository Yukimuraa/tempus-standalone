import { useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  LayoutGrid,
  type LucideIcon,
} from 'lucide-react';
import { MobileScreenPreview } from './MobileScreenPreviews';
import styles from './MobileShowcaseSection.module.css';

interface ShowcaseScreen {
  key: string;
  label: string;
  shortLabel: string;
  eyebrow: string;
  title: string;
  description: string;
  bullets: string[];
  src: string;
  Icon: LucideIcon;
}

export const SHOWCASE_SCREENS: ShowcaseScreen[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    shortLabel: 'Home',
    eyebrow: 'Real-Time Progress & Pace',
    title: 'Monitor Hours & Milestones at a Glance',
    description:
      'Stay on top of your degree requirement. See your total rendered hours, remaining time countdown, and overall completion percentage with zero guesswork.',
    bullets: [
      'Configurable target hour tracker',
      'Weekly rendering pace monitor',
      'Latest Daily Journal preview card',
    ],
    src: '/showcase/dashboard.png',
    Icon: LayoutGrid,
  },
  {
    key: 'time-logs',
    label: 'Time Logs',
    shortLabel: 'Logs',
    eyebrow: 'Attendance & DTTR',
    title: 'Track Morning & Afternoon Sessions',
    description:
      'Log actual training hours, describe tasks accomplished, and generate print-ready DTTR PDFs using built-in or uploaded templates.',
    bullets: [
      'Separate Morning & Afternoon sessions',
      'Built-in & uploaded PDF templates',
      'Clean View, Edit, and Delete controls',
    ],
    src: '/showcase/time-logs.png',
    Icon: Clock,
  },
  {
    key: 'reports',
    label: 'Reports',
    shortLabel: 'Reports',
    eyebrow: 'Training Summaries',
    title: 'Clear Weekly & Monthly Reports',
    description:
      'Review completed OJT hours across weeks and months to verify your pacing against your school’s completion deadline.',
    bullets: [
      'Accurate completed-hour totals',
      'Offline-ready summary views',
      'Consistent with Time Logs records',
    ],
    src: '/showcase/reports.png',
    Icon: FileText,
  },
  {
    key: 'calendar',
    label: 'Calendar',
    shortLabel: 'Calendar',
    eyebrow: 'Schedule & Holidays',
    title: 'See Every Shift, Holiday & Log Day',
    description:
      'Browse a Monday-first monthly calendar synced with your onboarding working schedule, confirmed holidays, attendance logs, and journal entries.',
    bullets: [
      'Onboarding schedule integration',
      'Philippine holiday management',
      'Direct links to attendance & journal',
    ],
    src: '/showcase/calendar.png',
    Icon: CalendarDays,
  },
  {
    key: 'journal',
    label: 'Daily Journal',
    shortLabel: 'Journal',
    eyebrow: 'Reflections & Streaks',
    title: 'Document Tasks & Learnings Offline',
    description:
      'Write daily tasks, key learnings, challenges, and reflections with automatic local saving, read/edit modes, and consecutive-day writing streaks.',
    bullets: [
      'One entry per day with autosave',
      'Draft & Completed reading mode',
      'Search across all five sections',
    ],
    src: '/showcase/journal.png',
    Icon: BookOpen,
  },
];

export function MobileShowcaseSection() {
  const [activeKey, setActiveKey] = useState(SHOWCASE_SCREENS[0].key);

  const active = SHOWCASE_SCREENS.find((s) => s.key === activeKey) ?? SHOWCASE_SCREENS[0];

  return (
    <section id="mobile-showcase" className={styles.section} aria-labelledby="showcase-heading">
      <div className="tempus-container">
        <div className={styles.heading}>
          <span className="tempus-section-eyebrow">Mobile Experience</span>
          <h2 id="showcase-heading" className="tempus-section-title">
            Experience the Tracker on Mobile
          </h2>
          <p className="tempus-lead-text">
            See how easy it is to manage your OJT hours, attendance, and daily progress with
            Tempus.
          </p>
        </div>

        <div className={styles.showcaseGrid}>
          {/* Left: Horizontal pill tabs + feature detail card */}
          <div className={styles.leftCol}>
            <div className={styles.tabBar} role="tablist" aria-label="Tempus mobile screens">
              {SHOWCASE_SCREENS.map(({ key, label, Icon }) => {
                const selected = key === active.key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className={`${styles.tabBtn} ${selected ? styles.tabBtnActive : ''}`}
                    onClick={() => setActiveKey(key)}
                  >
                    <Icon size={15} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <article className={styles.infoCard} role="tabpanel" aria-label={active.label}>
              <span className={styles.eyebrow}>{active.eyebrow}</span>
              <h3 className={styles.cardTitle}>{active.title}</h3>
              <p className={styles.cardDesc}>{active.description}</p>
              <div className={styles.divider} aria-hidden="true" />
              <ul className={styles.bulletList}>
                {active.bullets.map((item) => (
                  <li key={item} className={styles.bulletItem}>
                    <CheckCircle2 size={16} className={styles.bulletIcon} aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>

          {/* Right: Realistic iPhone-style frame matching reference */}
          <div className={styles.phoneWrap}>
            <div className={styles.phoneFrame} aria-label={`${active.label} mobile preview`}>
              <div className={styles.phoneViewport}>
                <div className={styles.statusBar} aria-hidden="true">
                  <span className={styles.statusTime}>9:41</span>
                  <div className={styles.dynamicIsland} />
                  <div className={styles.statusIcons}>
                    <span className={styles.battery}>
                      <span className={styles.batteryFill} />
                    </span>
                  </div>
                </div>

                <div className={styles.screenBody}>
                  <MobileScreenPreview screenKey={active.key} />
                </div>

                <div className={styles.phoneTabBar} aria-hidden="true">
                  {SHOWCASE_SCREENS.map(({ key, shortLabel, Icon }) => (
                    <button
                      key={key}
                      type="button"
                      tabIndex={-1}
                      className={`${styles.phoneTab} ${
                        key === active.key ? styles.phoneTabActive : ''
                      }`}
                      onClick={() => setActiveKey(key)}
                    >
                      <Icon size={14} aria-hidden="true" />
                      <span>{shortLabel}</span>
                    </button>
                  ))}
                </div>

                <div className={styles.homeIndicator} aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
