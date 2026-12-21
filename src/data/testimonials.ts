export interface ApprovedTestimonial {
  id: string;
  rating: 1 | 2 | 3 | 4 | 5;
  message: string;
  displayName: string;
}

/**
 * Manually curated, approved testimonials for the landing page carousel.
 *
 * Instructions:
 * - Do NOT add unapproved email submissions automatically.
 * - Add only genuine, verified user feedback with permission to display publicly.
 * - Each entry should include a unique `id`, `rating` (1-5), `message`, and `displayName`.
 * - Leave this array empty until genuine testimonials are ready to publish.
 */
export const APPROVED_TESTIMONIALS: ApprovedTestimonial[] = [];
