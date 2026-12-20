import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import { Button } from '../common/Button';
import { DashboardMockup } from './DashboardMockup';
import styles from './HeroSection.module.css';

export function HeroSection() {
  const handleExplore = () => {
    const el = document.getElementById('features');
    if (el) {
      const top = el.getBoundingClientRect().top + window.scrollY - 76;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  };

  return (
    <section id="top" className={styles.section}>
      <div className="tempus-container">
        <div className={styles.grid}>
          <div className={`${styles.content} tempus-reveal`}>
            <div className="tempus-badge-pill">
              <Sparkles size={14} aria-hidden="true" />
              <span>Standalone Offline-First OJT Edition</span>
            </div>

            <h1 className={styles.headline}>
              <span className={styles.brandLine}>Meet Tempus.</span>
              Track Your OJT Hours.{' '}
              <span className={styles.accentText}>Stay On Top of Your Progress.</span>
            </h1>

            <p className="tempus-lead-text">
              A focused, private workspace that helps students track their OJT hours, daily
              attendance, and training records right on their own device.
            </p>

            <div className={styles.ctaRow}>
              <Button to="/setup" variant="primary" size="lg">
                <span>Open Tempus Workspace</span>
                <ArrowRight size={18} aria-hidden="true" />
              </Button>
              <Button variant="secondary" size="lg" onClick={handleExplore}>
                Explore Features
              </Button>
            </div>

            <div className={styles.trustRow}>
              <span className={styles.trustItem}>
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>No Account Required</span>
              </span>
              <span className={styles.trustItem}>
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>Private Local Storage</span>
              </span>
              <span className={styles.trustItem}>
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>Installable PWA</span>
              </span>
            </div>
          </div>

          <div className={`${styles.mockupColumn} tempus-reveal tempus-delay-1`}>
            <DashboardMockup />
          </div>
        </div>
      </div>
    </section>
  );
}
