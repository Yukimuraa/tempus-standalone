import { Star } from 'lucide-react';
import type { PublicFeedbackItem } from '../../types/feedback';
import styles from './TestimonialsCarousel.module.css';

interface TestimonialsCarouselProps {
  items: PublicFeedbackItem[];
}

function FeedbackCard({ item }: { item: PublicFeedbackItem }) {
  return (
    <article className={styles.card} tabIndex={0}>
      <div className={styles.stars} aria-label={`${item.rating} out of 5 stars`}>
        {Array.from({ length: 5 }, (_, idx) => (
          <Star
            key={idx}
            size={14}
            fill={idx < item.rating ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        ))}
      </div>
      <p className={styles.message}>{item.message}</p>
      <span className={styles.author}>— {item.display_name}</span>
    </article>
  );
}

export function TestimonialsCarousel({ items }: TestimonialsCarouselProps) {
  if (items.length === 0) {
    return (
      <div className={styles.emptyCard} role="status">
        No public feedback yet. Be the first to share your experience with Tempus above.
      </div>
    );
  }

  // Repeat items enough times so CSS -50% translateX loops seamlessly without gaps
  const repeat = items.length < 4 ? Math.ceil(6 / items.length) : 2;
  const baseRowA: PublicFeedbackItem[] = [];
  for (let i = 0; i < repeat; i += 1) {
    baseRowA.push(...items);
  }
  const rowA = [...baseRowA, ...baseRowA];

  const reversed = [...items].reverse();
  const baseRowB: PublicFeedbackItem[] = [];
  for (let i = 0; i < repeat; i += 1) {
    baseRowB.push(...reversed);
  }
  const rowB = [...baseRowB, ...baseRowB];

  return (
    <div
      className={styles.wrapper}
      role="region"
      aria-label="Public visitor feedback"
    >
      <div className={styles.row}>
        <div className={`${styles.track} ${styles.trackLeft}`}>
          {rowA.map((item, idx) => (
            <FeedbackCard key={`a-${item.id}-${idx}`} item={item} />
          ))}
        </div>
      </div>

      <div className={styles.row}>
        <div className={`${styles.track} ${styles.trackRight}`}>
          {rowB.map((item, idx) => (
            <FeedbackCard key={`b-${item.id}-${idx}`} item={item} />
          ))}
        </div>
      </div>
    </div>
  );
}
