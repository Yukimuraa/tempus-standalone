import { useState } from 'react';
import { Check, Copy, HelpCircle, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../common/Button';
import { SUPPORT_EMAIL } from './FeedbackSection';
import styles from './SupportSection.module.css';

export function SupportSection() {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(SUPPORT_EMAIL);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <section id="support" className={styles.section} aria-labelledby="support-heading">
      <div className="tempus-container">
        <div className={styles.card}>
          <div className={styles.headingRow}>
            <span className="tempus-section-eyebrow">Help &amp; Support</span>
            <h2 id="support-heading" className="tempus-section-title">
              Need Further Assistance?
            </h2>
            <p className="tempus-lead-text">
              For technical issues, institutional setup inquiries, or account questions, contact our
              support desk:
            </p>
          </div>

          <div className={styles.contactBox}>
            <div className={styles.emailGroup}>
              <span className={styles.label}>Email</span>
              <a href={`mailto:${SUPPORT_EMAIL}`} className={styles.emailLink}>
                {SUPPORT_EMAIL}
              </a>
            </div>
            <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="secondary" size="sm" onClick={() => void handleCopy()}>
                {copied ? (
                  <>
                    <Check size={14} aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy size={14} aria-hidden="true" />
                    <span>Copy Email</span>
                  </>
                )}
              </Button>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                style={{ textDecoration: 'none' }}
              >
                <Button variant="primary" size="sm">
                  <Mail size={14} aria-hidden="true" />
                  <span>Contact Support</span>
                </Button>
              </a>
            </div>
          </div>

          <div className={styles.metaRow}>
            <div>
              <span className={styles.label} style={{ marginRight: 8 }}>
                Developer / Maintainer
              </span>
              <span className={styles.maintainerName}>Joemarie Damasing</span>
            </div>
            <Link to="/help" className={styles.emailLink} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem' }}>
              <HelpCircle size={14} aria-hidden="true" />
              <span>Visit Help &amp; FAQ</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
