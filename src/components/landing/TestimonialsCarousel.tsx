import { Star } from 'lucide-react';
import type { ApprovedTestimonial } from '../../data/testimonials';
import styles from './TestimonialsCarousel.module.css';

interface TestimonialsCarouselProps {
  testimonials: ApprovedTestimonial[];
}

function TestimonialCard({ item }: { item: ApprovedTestimonial }) {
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
      <span className={styles.author}>— {item.displayName}</span>
    </article>
  );
}

export function TestimonialsCarousel({ testimonials }: TestimonialsCarouselProps) {
  if (testimonials.length === 0) {
    return (
      <div className={styles.emptyCard} role="status">
        No published testimonials yet. Be the first to share your experience above — approved
        reviews will be featured here.
      </div>
    );
  }

  const rowA = [...testimonials, ...testimonials];
  const reversed = [...testimonials].reverse();
  const rowB = [...reversed, ...reversed];

  return (
    <div
      className={styles.wrapper}
      role="region"
      aria-label="Approved user testimonials"
    >
      <div className={styles.row}>
        <div className={`${styles.track} ${styles.trackLeft}`}>
          {rowA.map((item, idx) => (
            <TestimonialCard key={`a-${item.id}-${idx}`} item={item} />
          ))}
        </div>
      </div>

      <div className={styles.row}>
        <div className={`${styles.track} ${styles.trackRight}`}>
          {rowB.map((item, idx) => (
            <TestimonialCard key={`b-${item.id}-${idx}`} item={item} />
          ))}
        </div>
      </div>
    </div>
  );
}
