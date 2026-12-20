import { AlertTriangle, RotateCw } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { Button } from './Button';
import styles from './StateScreens.module.css';

export function AppLoadingScreen() {
  return (
    <div className={styles.screen} role="status" aria-live="polite">
      <div className={styles.card}>
        <div className={styles.brandRow}>
          <BrandLogo size={38} alt="Tempus" />
          <span className={styles.brandName}>Tempus</span>
        </div>
        <div className={styles.spinner} aria-hidden="true" />
        <p className={styles.loadingText}>Initializing local workspace…</p>
      </div>
    </div>
  );
}

interface DatabaseErrorScreenProps {
  message: string;
  onRetry: () => void;
}

export function DatabaseErrorScreen({ message, onRetry }: DatabaseErrorScreenProps) {
  return (
    <div className={styles.screen} role="alert">
      <div className={styles.card}>
        <div className={styles.iconBadge}>
          <AlertTriangle size={24} aria-hidden="true" />
        </div>
        <h1 className={styles.title}>Unable to Access Local Storage</h1>
        <p className={styles.message}>
          Tempus could not initialize its local IndexedDB database. None of your existing workspace
          data was modified or deleted.
        </p>
        <div className={styles.detail}>{message}</div>
        <Button variant="primary" size="md" onClick={onRetry}>
          <RotateCw size={16} aria-hidden="true" />
          <span>Retry</span>
        </Button>
      </div>
    </div>
  );
}
