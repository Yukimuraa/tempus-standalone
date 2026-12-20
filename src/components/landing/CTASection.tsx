import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '../common/Button';
import styles from './CTASection.module.css';

export function CTASection() {
  const handleExplore = () => {
    const el = document.getElementById('features');
    if (el) {
      const top = el.getBoundingClientRect().top + window.scrollY - 76;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  };

  return (
    <section className={styles.section}>
      <div className="tempus-container">
        <div className={`${styles.card} tempus-reveal`}>
          <span className="tempus-section-eyebrow">Ready to Begin</span>
          <h2 className={styles.title}>Open Your Personal Tempus Workspace.</h2>
          <p className={styles.description}>
            Keep your OJT hours, attendance logs, daily journal notes, and report preparation
            organized in one calm, private workspace on your device.
          </p>
          <div className={styles.actions}>
            <Button to="/setup" variant="primary" size="lg">
              <span>Open Tempus Workspace</span>
              <ArrowRight size={18} aria-hidden="true" />
            </Button>
            <Button variant="secondary" size="lg" onClick={handleExplore}>
              Explore Features
            </Button>
          </div>
          <div className={styles.checklist}>
            <span className={styles.checkItem}>
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>100% Free for Students</span>
            </span>
            <span className={styles.checkItem}>
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>Local Browser Storage</span>
            </span>
            <span className={styles.checkItem}>
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>No Sign-Up Required</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
