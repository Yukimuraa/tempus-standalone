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
  return (
    <section id="about" className={styles.section}>
      <div className="tempus-container">
        <div className={`${styles.card} tempus-reveal`}>
          <div className={styles.left}>
            <span className="tempus-section-eyebrow">About Tempus Standalone</span>
            <h2 className="tempus-section-title">Private, Local-First OJT Tracking</h2>
            <p className="tempus-lead-text">
              Tempus Standalone Offline-First Edition is built specifically for students who want a
              clean, reliable way to keep track of their internship hours without signing up for an
              online account.
            </p>
            <p className="tempus-lead-text">
              Because records live strictly inside your browser on this device, Tempus does not
              automatically sync across devices or store your logs on an external cloud server.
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
