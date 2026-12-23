import { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import {
  formatVisitCount,
  loadAndMaybeIncrementWebsiteVisits,
} from '../../services/visitorCounterService';
import styles from './VisitorCounter.module.css';

export function VisitorCounter() {
  const [loading, setLoading] = useState(true);
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    void loadAndMaybeIncrementWebsiteVisits().then((result) => {
      if (!active) return;
      setCount(result.count);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const displayValue = loading ? '…' : count !== null ? formatVisitCount(count) : '—';
  const ariaLabel = loading
    ? 'Loading website visits'
    : count !== null
      ? `${formatVisitCount(count)} Website Visits`
      : 'Website visits count unavailable';

  return (
    <div
      className={styles.counter}
      role="status"
      aria-live="polite"
      aria-busy={loading}
      aria-label={ariaLabel}
      title={count === null && !loading ? 'Visit count unavailable right now' : undefined}
    >
      <Eye size={13} className={styles.icon} aria-hidden="true" />
      <span className={styles.count}>{displayValue}</span>
      <span className={styles.label}>Website Visits</span>
    </div>
  );
}
