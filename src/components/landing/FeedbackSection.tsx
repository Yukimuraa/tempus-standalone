import React, { useState } from 'react';
import { Check, Copy, Mail, Star } from 'lucide-react';
import { APPROVED_TESTIMONIALS } from '../../data/testimonials';
import { Button } from '../common/Button';
import styles from './FeedbackSection.module.css';
import { TestimonialsCarousel } from './TestimonialsCarousel';

export const SUPPORT_EMAIL = 'dayonmakima@gmail.com';

export function buildFeedbackEmailBody(input: {
  rating: number;
  message: string;
  displayName?: string;
  email?: string;
}): string {
  const lines = [
    `Star Rating: ${input.rating} / 5`,
    '',
    'Feedback:',
    input.message.trim(),
  ];
  if (input.displayName?.trim()) {
    lines.push('', `Display Name: ${input.displayName.trim()}`);
  }
  if (input.email?.trim()) {
    lines.push(`Reply Email: ${input.email.trim()}`);
  }
  return lines.join('\n');
}

export function buildFeedbackMailtoUrl(input: {
  rating: number;
  message: string;
  displayName?: string;
  email?: string;
}): string {
  const subject = encodeURIComponent('Tempus User Feedback');
  const body = encodeURIComponent(buildFeedbackEmailBody(input));
  return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
}

export function FeedbackSection() {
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
      setStatus({ type: 'error', text: 'Please enter your feedback message before submitting.' });
      return;
    }

    const mailto = buildFeedbackMailtoUrl({ rating, message, displayName, email });
    window.location.href = mailto;
    setStatus({
      type: 'success',
      text: 'Opening your email app with your prepared feedback. Your feedback is sent only after you send the email.',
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
          text: 'Prepared feedback copied to clipboard. Paste it into an email to dayonmakima@gmail.com.',
        });
      } else {
        setStatus({
          type: 'error',
          text: 'Clipboard access is unavailable. Please email dayonmakima@gmail.com manually.',
        });
      }
    } catch {
      setStatus({
        type: 'error',
        text: 'Could not copy automatically. Please email dayonmakima@gmail.com manually.',
      });
    }
  };

  return (
    <section id="feedback" className={styles.section} aria-labelledby="feedback-heading">
      <div className="tempus-container">
        <div className={styles.stack}>
          <div className={styles.heading}>
            <span className="tempus-section-eyebrow">Feedback &amp; Ratings</span>
            <h2 id="feedback-heading" className="tempus-section-title">
              Share Your Experience
            </h2>
            <p className="tempus-lead-text">
              Have you used OJT Hours Tracker? Let us know what you think.
            </p>
          </div>

          <form className={styles.card} onSubmit={handleSubmit} noValidate>
            <div className={styles.fieldGroup}>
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
                        size={18}
                        fill={active ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="feedback-message" className={styles.label}>
                Feedback Message
              </label>
              <textarea
                id="feedback-message"
                className={styles.textarea}
                placeholder="Tell us what works well or what we should improve..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>

            <div className={styles.twoCol}>
              <div className={styles.fieldGroup}>
                <label htmlFor="feedback-name" className={styles.label}>
                  Display Name <span className={styles.optional}>(optional)</span>
                </label>
                <input
                  id="feedback-name"
                  type="text"
                  className={styles.input}
                  placeholder="Your name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
              <div className={styles.fieldGroup}>
                <label htmlFor="feedback-email" className={styles.label}>
                  Email Address <span className={styles.optional}>(optional)</span>
                </label>
                <input
                  id="feedback-email"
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
                className={`${styles.feedback} ${
                  status.type === 'success' ? styles.feedbackSuccess : styles.feedbackError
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
              No account or backend is used. Submitting opens your email client addressed to{' '}
              <strong>{SUPPORT_EMAIL}</strong>.
            </p>
          </form>

          <TestimonialsCarousel testimonials={APPROVED_TESTIMONIALS} />
        </div>
      </div>
    </section>
  );
}
