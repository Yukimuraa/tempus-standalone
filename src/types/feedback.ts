export interface PublicFeedbackItem {
  id: string;
  display_name: string;
  rating: 1 | 2 | 3 | 4 | 5;
  message: string;
  created_at: string;
}

export interface FeedbackDistribution {
  1: number;
  2: number;
  3: number;
  4: number;
  5: number;
}

export interface FeedbackStatistics {
  total: number;
  average: number;
  distribution: FeedbackDistribution;
}

export interface FeedbackSubmissionInput {
  displayName: string;
  rating: number;
  message: string;
  /** Optional hidden honeypot field; must remain empty for human submissions. */
  honeypot?: string;
}
