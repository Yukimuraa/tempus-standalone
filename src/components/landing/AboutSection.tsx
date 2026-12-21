import { HardDrive, ShieldCheck, Smartphone } from 'lucide-react';
import styles from './AboutSection.module.css';

const PRINCIPLES = [
  {
    title: 'Stored on Your Device',
    text: 'Your workspace is stored in local browser IndexedDB — no remote server or cloud account required.',
    Icon: HardDrive,
  },
  {
    title: 'You Control Your Backups',
    text: 'Manual backup export and restore tools in upcoming phases will let you move or safeguard records yourself.',
    Icon: ShieldCheck,
  },
  {
    title: 'Built for Phone & Desktop',
    text: 'Responsive layouts and PWA support make it comfortable to check and maintain records anywhere.',
    Icon: Smartphone,
  },
];

export function AboutSection() {
  const currentYear = new Date().getFullYear();

  return (
    <section id="about" className={styles.section}>
      <div className="tempus-container">
        <div className={`${styles.card} tempus-reveal`}>
          <div className={styles.left}>
            <span className="tempus-section-eyebrow">About Tempus</span>
            <h2 className="tempus-section-title">Private, Local-First OJT Tracking</h2>
            <p className="tempus-lead-text">
              Tempus is designed to help students manage their on-the-job training experience
              through organized attendance tracking, daily journals, and progress monitoring.
            </p>
            <p className="tempus-lead-text">
              Because records live strictly inside your browser on this device, Tempus does not
              automatically sync across devices or store your logs on an external cloud server.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginTop: 8, paddingTop: 14, borderTop: '1px solid var(--border-subtle)', fontSize: '0.84rem' }}>
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                  Publisher
                </div>
                <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>
                  JOEMARIE DAMASING
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                  Developer / Maintainer
                </div>
                <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>
                  Joemarie Damasing
                </div>
              </div>
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 4 }}>
              &copy; {currentYear} JOEMARIE DAMASING. All rights reserved.
            </p>
          </div>

          <div className={styles.right}>
            {PRINCIPLES.map(({ title, text, Icon }) => (
              <div key={title} className={styles.principle}>
                <div className={styles.principleIcon}>
                  <Icon size={18} aria-hidden="true" />
                </div>
                <div>
                  <h3 className={styles.principleTitle}>{title}</h3>
                  <p className={styles.principleText}>{text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
