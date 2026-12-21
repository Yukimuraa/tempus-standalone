import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, HelpCircle, Mail, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../../components/common/BrandLogo';
import { Button } from '../../components/common/Button';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import {
  buildFeedbackEmailBody,
  buildFeedbackMailtoUrl,
  SUPPORT_EMAIL,
} from '../../components/landing/FeedbackSection';
import { FooterSection } from '../../components/landing/FooterSection';
import { TestimonialsCarousel } from '../../components/landing/TestimonialsCarousel';
import { APPROVED_TESTIMONIALS } from '../../data/testimonials';
import styles from './PublicPages.module.css';

interface PublicPageShellProps {
  title: string;
  wide?: boolean;
  children: React.ReactNode;
}

function PublicPageShell({ title, wide = false, children }: PublicPageShellProps) {
  useEffect(() => {
    document.title = `${title} — Tempus`;
  }, [title]);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className="tempus-container">
          <div className={styles.headerInner}>
            <Link to="/landing" className={styles.brand}>
              <BrandLogo size={32} alt="Tempus Logo" />
              <span>Tempus</span>
            </Link>
            <div className={styles.headerActions}>
              <ThemeToggle variant="compact" />
            </div>
          </div>
        </div>
      </header>

      <main className={styles.main}>
        <div className={`${styles.container} ${wide ? styles.containerWide : ''}`}>
          <Link to="/landing" className={styles.backLink}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
          {children}
        </div>
      </main>

      <FooterSection />
    </div>
  );
}

export function FeedbackPage() {
  const [rating, setRating] = useState<number>(0);
  const [message, setMessage] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setStatus(null);

    if (rating < 1 || rating > 5) {
      setStatus({ type: 'error', text: 'Please select a star rating from 1 to 5.' });
      return;
    }
    if (!message.trim()) {
      setStatus({
        type: 'error',
        text: 'Please enter your feedback message before submitting.',
      });
      return;
    }

    window.location.href = buildFeedbackMailtoUrl({ rating, message, displayName, email });
    setStatus({
      type: 'success',
      text: 'Opening your default email app with your prepared feedback. Your message is sent only after you send the email.',
    });
  };

  const handleCopyFallback = async () => {
    setStatus(null);
    if (rating < 1 || rating > 5) {
      setStatus({ type: 'error', text: 'Please select a star rating before copying feedback.' });
      return;
    }
    if (!message.trim()) {
      setStatus({ type: 'error', text: 'Please write your feedback message before copying.' });
      return;
    }

    const text = `To: ${SUPPORT_EMAIL}\nSubject: Tempus User Feedback\n\n${buildFeedbackEmailBody({
      rating,
      message,
      displayName,
      email,
    })}`;

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
        setStatus({
          type: 'success',
          text: `Prepared feedback copied to clipboard. Paste it into an email to ${SUPPORT_EMAIL}.`,
        });
      } else {
        setStatus({
          type: 'error',
          text: `Clipboard access is unavailable. Please email ${SUPPORT_EMAIL} manually.`,
        });
      }
    } catch {
      setStatus({
        type: 'error',
        text: `Could not copy automatically. Please email ${SUPPORT_EMAIL} manually.`,
      });
    }
  };

  const approvedCount = APPROVED_TESTIMONIALS.length;
  const averageRating =
    approvedCount > 0
      ? (
          APPROVED_TESTIMONIALS.reduce((sum, item) => sum + item.rating, 0) / approvedCount
        ).toFixed(1)
      : '—';

  return (
    <PublicPageShell title="Feedback & Ratings" wide>
      <article className={styles.contentCard}>
        <div className={styles.headingBlock}>
          <span className={styles.eyebrow}>Feedback &amp; Ratings</span>
          <h1 className={styles.title}>Share Your Experience</h1>
          <p className={styles.lead}>
            Have you used OJT Hours Tracker? Let us know what you think.
          </p>
        </div>

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.field}>
          <span className={styles.label}>Star Rating</span>
          <div className={styles.starRow} role="radiogroup" aria-label="Star rating">
            {[1, 2, 3, 4, 5].map((value) => {
              const active = value <= rating;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={rating === value}
                  aria-label={`${value} star${value === 1 ? '' : 's'}`}
                  className={`${styles.starBtn} ${active ? styles.starBtnActive : ''}`}
                  onClick={() => {
                    setRating(value);
                    setStatus(null);
                  }}
                >
                  <Star
                    size={19}
                    fill={active ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.field}>
          <label htmlFor="public-feedback-message" className={styles.label}>
            Feedback Message
          </label>
          <textarea
            id="public-feedback-message"
            className={styles.textarea}
            placeholder="Share what works well or what could be improved..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>

        <div className={styles.twoCol}>
          <div className={styles.field}>
            <label htmlFor="public-feedback-name" className={styles.label}>
              Display Name <span className={styles.optional}>(optional)</span>
            </label>
            <input
              id="public-feedback-name"
              type="text"
              className={styles.input}
              placeholder="Your name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="public-feedback-email" className={styles.label}>
              Email Address <span className={styles.optional}>(optional)</span>
            </label>
            <input
              id="public-feedback-email"
              type="email"
              className={styles.input}
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>

        {status && (
          <div
            role={status.type === 'error' ? 'alert' : 'status'}
            className={`${styles.status} ${
              status.type === 'success' ? styles.statusSuccess : styles.statusError
            }`}
          >
            {status.text}
          </div>
        )}

        <div className={styles.actions}>
          <Button type="submit" variant="primary" size="md">
            <Mail size={16} aria-hidden="true" />
            <span>Submit Feedback</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => void handleCopyFallback()}
          >
            {copied ? (
              <>
                <Check size={16} aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy size={16} aria-hidden="true" />
                <span>Copy Feedback</span>
              </>
            )}
          </Button>
        </div>

          <p className={styles.hint}>
            Feedback is prepared locally and addressed to <strong>{SUPPORT_EMAIL}</strong>. No
            account or backend server is used.
          </p>
        </form>
      </article>

      <section className={styles.dividerSection} aria-labelledby="community-reviews-heading">
        <h2 id="community-reviews-heading" className={styles.subHeading}>
          Community Feedback
        </h2>
        <div className={styles.statsRow}>
          <div className={styles.statTile}>
            <span className={styles.statLabel}>Approved Reviews</span>
            <span className={styles.statValue}>{approvedCount}</span>
          </div>
          <div className={styles.statTile}>
            <span className={styles.statLabel}>Average Rating</span>
            <span className={styles.statValue}>{averageRating}</span>
          </div>
        </div>
        <TestimonialsCarousel testimonials={APPROVED_TESTIMONIALS} />
      </section>
    </PublicPageShell>
  );
}

export function AboutTempusPage() {
  const currentYear = new Date().getFullYear();

  return (
    <PublicPageShell title="About Tempus">
      <article className={styles.contentCard}>
        <div className={styles.headingBlock}>
          <span className={styles.eyebrow}>About</span>
          <h1 className={styles.title}>About Tempus</h1>
        </div>

        <p className={styles.prose}>
          Tempus is designed to help students manage their on-the-job training experience through
          organized attendance tracking, daily journals, and progress monitoring.
        </p>

        <p className={styles.prose}>
          Built as a local-first, offline-capable web application, Tempus stores your workspace
          directly in your browser using IndexedDB—without requiring remote accounts, passwords, or
          cloud databases.
        </p>

        <div className={styles.metaList}>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>Publisher</span>
            <span className={styles.metaValue}>JOEMARIE DAMASING</span>
          </div>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>Developer / Maintainer</span>
            <span className={styles.metaValue}>Joemarie Damasing</span>
          </div>
        </div>

        <p className={styles.copyright}>
          &copy; {currentYear} JOEMARIE DAMASING. All rights reserved.
        </p>
      </article>
    </PublicPageShell>
  );
}

export function SupportPage() {
  const [copied, setCopied] = useState(false);

  const handleCopyEmail = async () => {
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
    <PublicPageShell title="Help & Support">
      <article className={styles.contentCard}>
        <div className={styles.headingBlock}>
          <span className={styles.eyebrow}>Help &amp; Support</span>
          <h1 className={styles.title}>Need Further Assistance?</h1>
          <p className={styles.lead}>
            For technical issues, institutional setup inquiries, or account questions, contact our
            support desk:
          </p>
        </div>

        <div className={styles.contactRow}>
          <div className={styles.metaItem}>
            <span className={styles.metaLabel}>Email</span>
            <a href={`mailto:${SUPPORT_EMAIL}`} className={styles.emailLink}>
              {SUPPORT_EMAIL}
            </a>
          </div>
          <div className={styles.actions}>
            <Button variant="secondary" size="sm" onClick={() => void handleCopyEmail()}>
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
            <a href={`mailto:${SUPPORT_EMAIL}`} style={{ textDecoration: 'none' }}>
              <Button variant="primary" size="sm">
                <Mail size={14} aria-hidden="true" />
                <span>Send Email</span>
              </Button>
            </a>
          </div>
        </div>

        <div className={styles.metaItem}>
          <span className={styles.metaLabel}>Developer / Maintainer</span>
          <span className={styles.metaValue}>Joemarie Damasing</span>
        </div>

        <Link to="/help" className={styles.secondaryLink}>
          <HelpCircle size={15} aria-hidden="true" />
          <span>Browse Help &amp; FAQ</span>
        </Link>
      </article>
    </PublicPageShell>
  );
}
