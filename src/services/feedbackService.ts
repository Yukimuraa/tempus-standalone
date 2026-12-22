import type {
  FeedbackDistribution,
  FeedbackStatistics,
  FeedbackSubmissionInput,
  PublicFeedbackItem,
} from '../types/feedback';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export const PUBLIC_FEEDBACK_TABLE = 'public_feedback';
export const FEEDBACK_CACHE_KEY = 'tempus-public-feedback-cache-v1';
export const MIN_NAME_LENGTH = 1;
export const MAX_NAME_LENGTH = 80;
export const MIN_MESSAGE_LENGTH = 5;
export const MAX_MESSAGE_LENGTH = 1000;

export class FeedbackValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FeedbackValidationError';
  }
}

export interface FeedbackFetchResult {
  items: PublicFeedbackItem[];
  source: 'live' | 'cache' | 'unconfigured';
  error?: string;
}

export function validateFeedbackInput(input: FeedbackSubmissionInput): {
  display_name: string;
  rating: 1 | 2 | 3 | 4 | 5;
  message: string;
} {
  if (input.honeypot && input.honeypot.trim().length > 0) {
    throw new FeedbackValidationError('Submission rejected by spam protection.');
  }

  const display_name = input.displayName.trim().replace(/\s+/g, ' ');
  if (display_name.length < MIN_NAME_LENGTH) {
    throw new FeedbackValidationError('Please enter your name.');
  }
  if (display_name.length > MAX_NAME_LENGTH) {
    throw new FeedbackValidationError(`Name must be ${MAX_NAME_LENGTH} characters or fewer.`);
  }

  if (
    typeof input.rating !== 'number' ||
    !Number.isInteger(input.rating) ||
    input.rating < 1 ||
    input.rating > 5
  ) {
    throw new FeedbackValidationError('Please select a star rating from 1 to 5.');
  }

  const message = input.message.trim();
  if (message.length < MIN_MESSAGE_LENGTH) {
    throw new FeedbackValidationError(
      `Feedback message must be at least ${MIN_MESSAGE_LENGTH} characters.`,
    );
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    throw new FeedbackValidationError(
      `Feedback message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
    );
  }

  return {
    display_name,
    rating: input.rating as 1 | 2 | 3 | 4 | 5,
    message,
  };
}

export function calculateFeedbackStatistics(items: PublicFeedbackItem[]): FeedbackStatistics {
  const distribution: FeedbackDistribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  if (items.length === 0) {
    return { total: 0, average: 0, distribution };
  }

  let sum = 0;
  for (const item of items) {
    const r = Math.min(5, Math.max(1, Math.round(item.rating))) as 1 | 2 | 3 | 4 | 5;
    distribution[r] += 1;
    sum += r;
  }

  return {
    total: items.length,
    average: Number((sum / items.length).toFixed(1)),
    distribution,
  };
}

export function readCachedPublicFeedback(): PublicFeedbackItem[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(FEEDBACK_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PublicFeedbackItem =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.display_name === 'string' &&
        typeof item.rating === 'number' &&
        item.rating >= 1 &&
        item.rating <= 5 &&
        typeof item.message === 'string' &&
        typeof item.created_at === 'string',
    );
  } catch {
    return [];
  }
}

export function cachePublicFeedback(items: PublicFeedbackItem[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(FEEDBACK_CACHE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export async function fetchPublicFeedback(): Promise<FeedbackFetchResult> {
  const cached = readCachedPublicFeedback();

  if (!isSupabaseConfigured()) {
    return {
      items: cached,
      source: cached.length > 0 ? 'cache' : 'unconfigured',
    };
  }

  if (isBrowserOffline()) {
    return {
      items: cached,
      source: 'cache',
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { items: cached, source: 'unconfigured' };
  }

  try {
    const { data, error } = await client
      .from(PUBLIC_FEEDBACK_TABLE)
      .select('id, display_name, rating, message, created_at')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      return {
        items: cached,
        source: 'cache',
        ...(cached.length === 0
          ? { error: 'Unable to load latest feedback right now. Please try again shortly.' }
          : {}),
      };
    }

    const items = (data ?? []) as PublicFeedbackItem[];
    cachePublicFeedback(items);
    return { items, source: 'live' };
  } catch {
    return {
      items: cached,
      source: 'cache',
      ...(cached.length === 0
        ? { error: 'Network error while loading public feedback.' }
        : {}),
    };
  }
}

export async function submitPublicFeedback(
  input: FeedbackSubmissionInput,
): Promise<PublicFeedbackItem> {
  const validated = validateFeedbackInput(input);

  if (isBrowserOffline()) {
    throw new Error(
      'An internet connection is required to submit public feedback. Please reconnect and try again.',
    );
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      'Public feedback service is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect Supabase.',
    );
  }

  const { data, error } = await client
    .from(PUBLIC_FEEDBACK_TABLE)
    .insert({
      display_name: validated.display_name,
      rating: validated.rating,
      message: validated.message,
    })
    .select('id, display_name, rating, message, created_at')
    .single();

  if (error || !data) {
    throw new Error('Could not submit feedback right now. Please try again later.');
  }

  const saved = data as PublicFeedbackItem;
  const cached = readCachedPublicFeedback();
  cachePublicFeedback([saved, ...cached.filter((item) => item.id !== saved.id)]);
  return saved;
}
