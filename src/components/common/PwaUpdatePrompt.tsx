import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from './Button';
import styles from './PwaUpdatePrompt.module.css';

export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        window.setInterval(() => {
          void registration.update().catch(() => {
            // Silently ignore transient offline update checks
          });
        }, 60 * 60 * 1000);
      }
    },
    onRegisterError(error) {
      console.error('[Tempus PWA] Service worker registration error:', error);
    },
  });

  if (!needRefresh) {
    return null;
  }

  return (
    <div className={styles.wrapper} role="dialog" aria-live="polite" aria-label="Application update available">
      <div className={styles.card}>
        <div className={styles.header}>
          <div className={styles.titleRow}>
            <div className={styles.icon}>
              <RefreshCw size={17} aria-hidden="true" />
            </div>
            <div>
              <h2 className={styles.title}>Update Available</h2>
            </div>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={() => setNeedRefresh(false)}
            aria-label="Dismiss update notification"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <p className={styles.description}>
          A newer version of Tempus has been downloaded. Refresh now to apply the update.
        </p>

        <div className={styles.actions}>
          <Button variant="ghost" size="sm" onClick={() => setNeedRefresh(false)}>
            Later
          </Button>
          <Button variant="accent" size="sm" onClick={() => void updateServiceWorker(true)}>
            Update Now
          </Button>
        </div>
      </div>
    </div>
  );
}
