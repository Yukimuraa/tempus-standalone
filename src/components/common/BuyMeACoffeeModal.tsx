import { useEffect, useId, useRef } from 'react';
import { Coffee, X } from 'lucide-react';
import styles from './BuyMeACoffeeModal.module.css';

interface BuyMeACoffeeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function BuyMeACoffeeModal({ isOpen, onClose }: BuyMeACoffeeModalProps) {
  const titleId = useId();
  const descId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClick={onClose}
    >
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <div className={styles.titleRow}>
              <Coffee size={19} className={styles.coffeeIcon} aria-hidden="true" />
              <h2 id={titleId} className={styles.title}>
                Buy Me a Coffee
              </h2>
            </div>
            <p id={descId} className={styles.subtitle}>
              Enjoying Tempus? Your support helps keep the project growing and improving. Thank you!
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className={styles.closeBtn}
            aria-label="Close Buy Me a Coffee modal"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.body}>
          <span className={styles.channelBadge}>Support via Maya</span>

          <div className={styles.qrFrame}>
            <img
              src="/maya-support-qr.jpg"
              alt="Maya QR code to support Tempus developer Joemarie Damasing"
              className={styles.qrImage}
            />
          </div>

          <p className={styles.instruction}>
            Open your Maya app and scan the QR code to send your support.
          </p>
          <p className={styles.note}>
            Your contribution goes directly to the developer&apos;s Maya account.
          </p>
        </div>
      </div>
    </div>
  );
}
