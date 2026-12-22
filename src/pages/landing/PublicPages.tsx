import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Coffee,
  Copy,
  HelpCircle,
  Mail,
  Send,
  Star,
  WifiOff,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../../components/common/BrandLogo';
import { Button } from '../../components/common/Button';
import { BuyMeACoffeeModal } from '../../components/common/BuyMeACoffeeModal';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { FooterSection } from '../../components/landing/FooterSection';
import { TestimonialsCarousel } from '../../components/landing/TestimonialsCarousel';
import {
  calculateFeedbackStatistics,
  FeedbackValidationError,
  fetchPublicFeedback,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  submitPublicFeedback,
} from '../../services/feedbackService';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import type { PublicFeedbackItem } from '../../types/feedback';
import styles from './PublicPages.module.css';

export const SUPPORT_EMAIL = 'dayonmakima@gmail.com';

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
  const [items, setItems] = useState<PublicFeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<'live' | 'cache' | 'unconfigured'>('live');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  // Strictly ONLY these 3 visible fields: Name, Star Rating, Feedback Message
  const [displayName, setDisplayName] = useState('');
  const [rating, setRating] = useState<number>(0);
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const configured = isSupabaseConfigured();

  const loadFeedback = useCallback(async () => {
    setLoading(true);
    const result = await fetchPublicFeedback();
    setItems(result.items);
    setSource(result.source);
    setLoadError(result.error ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadFeedback();
  }, [loadFeedback]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void loadFeedback();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadFeedback]);

  const stats = useMemo(() => calculateFeedbackStatistics(items), [items]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatus(null);

    if (!isOnline) {
      setStatus({
        type: 'error',
        text: 'You are offline. Submitting public feedback requires an internet connection.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const saved = await submitPublicFeedback({
        displayName,
        rating,
        message,
        honeypot,
      });
      setItems((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
      setSource('live');
      setLoadError(null);
      setDisplayName('');
      setRating(0);
      setMessage('');
      setHoneypot('');
      setStatus({
        type: 'success',
        text: 'Thank you! Your feedback has been published publicly.',
      });
    } catch (err) {
      setStatus({
        type: 'error',
        text:
          err instanceof FeedbackValidationError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Unable to submit feedback right now. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PublicPageShell title="Feedback & Ratings" wide>
      <article className={styles.contentCard}>
        <div className={styles.headingBlock}>
          <span className={styles.eyebrow}>Feedback &amp; Ratings</span>
          <h1 className={styles.title}>Share Your Experience</h1>
          <p className={styles.lead}>
            Share how Tempus supports your On-the-Job Training hours, attendance, and journals.
          </p>
        </div>

        {!isOnline && (
          <div className={`${styles.status} ${styles.statusWarning}`} role="status">
            <WifiOff
              size={15}
              style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }}
              aria-hidden="true"
            />
            You are currently offline. Submitting public feedback requires an internet connection.
          </div>
        )}

        {isOnline && !configured && (
          <div className={`${styles.status} ${styles.statusWarning}`} role="status">
            <AlertTriangle
              size={15}
              style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }}
              aria-hidden="true"
            />
            Public feedback is not connected yet. Configure <code>VITE_SUPABASE_URL</code> and{' '}
            <code>VITE_SUPABASE_ANON_KEY</code> to enable live shared submissions.
          </div>
        )}

        <form className={styles.form} onSubmit={(e) => void handleSubmit(e)} noValidate>
          {/* Hidden honeypot anti-spam trap */}
          <div className={styles.honeypot} aria-hidden="true">
            <label htmlFor="feedback-website">Leave this blank</label>
            <input
              id="feedback-website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="public-feedback-name" className={styles.label}>
              Name
            </label>
            <input
              id="public-feedback-name"
              type="text"
              className={styles.input}
              placeholder="Enter your name"
              maxLength={MAX_NAME_LENGTH}
              required
              disabled={!isOnline || isSubmitting}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>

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
                    disabled={!isOnline || isSubmitting}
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
              maxLength={MAX_MESSAGE_LENGTH}
              required
              disabled={!isOnline || isSubmitting}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <span className={styles.charCount}>
              {message.length} / {MAX_MESSAGE_LENGTH}
            </span>
          </div>

          <p className={styles.publicNotice}>
            <strong>
              Your name, rating, and feedback message will be publicly visible to other Tempus
              visitors.
            </strong>
          </p>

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
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={!isOnline || isSubmitting}
            >
              <Send size={15} aria-hidden="true" />
              <span>{isSubmitting ? 'Submitting…' : 'Submit Feedback'}</span>
            </Button>
          </div>
        </form>
      </article>

      <section className={styles.dividerSection} aria-labelledby="community-reviews-heading">
        <h2 id="community-reviews-heading" className={styles.subHeading}>
          Public Feedback Statistics
        </h2>

        {loadError && isOnline && (
          <div className={`${styles.status} ${styles.statusWarning}`} role="status">
            {loadError}
          </div>
        )}

        {loading ? (
          <p className={styles.hint}>Loading public feedback…</p>
        ) : !isOnline && items.length === 0 ? (
          <div className={`${styles.status} ${styles.statusWarning}`} role="status">
            You&apos;re offline and no previously loaded feedback is cached on this device yet.
          </div>
        ) : (
          <>
            {(!isOnline || source === 'cache') && items.length > 0 && (
              <p className={styles.hint} role="status">
                {!isOnline
                  ? "You're offline. Showing previously loaded feedback."
                  : 'Showing previously loaded feedback.'}
              </p>
            )}

            <div className={styles.statsRow}>
              <div className={styles.statTile}>
                <span className={styles.statLabel}>Average Rating</span>
                <span className={styles.statValue}>
                  {stats.total > 0 ? `${stats.average} / 5` : '—'}
                </span>
              </div>
              <div className={styles.statTile}>
                <span className={styles.statLabel}>Total Submissions</span>
                <span className={styles.statValue}>{stats.total}</span>
              </div>
            </div>

            <div className={styles.distList} aria-label="Rating distribution">
              {([5, 4, 3, 2, 1] as const).map((star) => {
                const count = stats.distribution[star];
                const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
                return (
                  <div key={star} className={styles.distRow}>
                    <span className={styles.distLabel}>{star} ★</span>
                    <div
                      className={styles.distTrack}
                      role="progressbar"
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${star} star ratings`}
                    >
                      <div className={styles.distFill} style={{ width: `${pct}%` }} />
                    </div>
                    <span className={styles.distCount}>{count}</span>
                  </div>
                );
              })}
            </div>

            <TestimonialsCarousel items={items} />
          </>
        )}
      </section>
    </PublicPageShell>
  );
}

export function AboutTempusPage() {
  const currentYear = new Date().getFullYear();
  const [supportOpen, setSupportOpen] = useState(false);

  return (
    <PublicPageShell title="About Tempus">
      <article className={styles.contentCard}>
        <div className={styles.headingBlock}>
          <span className={styles.eyebrow}>About</span>
          <h1 className={styles.title}>About Tempus</h1>
        </div>

        <p className={styles.prose}>
          Tempus is designed to help students manage their On-the-Job Training experience through
          organized attendance tracking, daily journals, progress monitoring, and useful reporting
          tools.
        </p>

        <p className={styles.prose}>
          Built as a local-first, offline-capable web application, Tempus stores your private
          workspace directly in your browser using IndexedDB—without requiring remote accounts,
          passwords, or cloud databases.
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

        <section className={styles.supportBlock} aria-labelledby="about-support-heading">
          <div className={styles.supportCopy}>
            <h2 id="about-support-heading" className={styles.subHeading}>
              Support Tempus
            </h2>
            <p className={styles.prose}>
              Enjoying Tempus? You can support continued development directly through Maya.
            </p>
          </div>
          <div className={styles.actions}>
            <Button variant="secondary" size="sm" onClick={() => setSupportOpen(true)}>
              <Coffee size={15} aria-hidden="true" />
              <span>Buy Me a Coffee</span>
            </Button>
          </div>
        </section>

        <p className={styles.copyright}>
          &copy; {currentYear} JOEMARIE DAMASING. All rights reserved.
        </p>
      </article>

      <BuyMeACoffeeModal isOpen={supportOpen} onClose={() => setSupportOpen(false)} />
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
