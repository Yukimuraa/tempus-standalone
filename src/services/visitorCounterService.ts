import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export const PRODUCTION_VISITOR_ORIGIN = 'https://tempus-standalone.pages.dev';
export const SITE_VISIT_COUNTER_TABLE = 'site_visit_counter';
export const SITE_VISIT_COUNTER_ID = 'tempus-landing';
export const INCREMENT_VISIT_RPC = 'increment_website_visit';
export const VISIT_GUARD_STORAGE_KEY = 'tempus-website-visit-guard-v1';
export const VISIT_LOCK_NAME = 'tempus-website-visit-lock';
export const VISIT_DEDUPE_WINDOW_MS = 30 * 60 * 1000; // 30 minutes

export type VisitorCounterStatus = 'ready' | 'unconfigured' | 'offline' | 'error';

export interface VisitorCounterResult {
  count: number | null;
  incremented: boolean;
  status: VisitorCounterStatus;
}

interface StoredVisitGuard {
  ts: number;
  token: string;
}

// Deduplicates concurrent calls within the same JS module lifetime
// (e.g., React StrictMode double-effects or multiple component mounts).
let inFlightPromise: Promise<VisitorCounterResult> | null = null;

function generateToken(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fall back to timestamp + random string
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isProductionVisitorOrigin(origin?: string): boolean {
  const currentOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return currentOrigin === PRODUCTION_VISITOR_ORIGIN;
}

export function formatVisitCount(count: number): string {
  return new Intl.NumberFormat('en-US').format(Math.max(0, Math.floor(count)));
}

function readActiveGuard(nowMs: number): StoredVisitGuard | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(VISIT_GUARD_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredVisitGuard>;
    if (
      typeof parsed.ts === 'number' &&
      Number.isFinite(parsed.ts) &&
      typeof parsed.token === 'string' &&
      parsed.token.length > 0 &&
      nowMs - parsed.ts < VISIT_DEDUPE_WINDOW_MS &&
      parsed.ts <= nowMs + 60_000
    ) {
      return { ts: parsed.ts, token: parsed.token };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Attempts to reserve the 30-minute cross-tab increment guard in localStorage.
 * Re-reads immediately after writing to detect a near-simultaneous write from another tab.
 * Returns the winning token if this caller owns the reservation, otherwise null.
 */
function tryAcquireCrossTabGuard(nowMs: number): string | null {
  if (readActiveGuard(nowMs)) {
    return null;
  }

  const token = generateToken();
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return token;
    }
    const payload: StoredVisitGuard = { ts: nowMs, token };
    window.localStorage.setItem(VISIT_GUARD_STORAGE_KEY, JSON.stringify(payload));
    const confirmed = readActiveGuard(nowMs);
    return confirmed && confirmed.token === token ? token : null;
  } catch {
    return token;
  }
}

function releaseCrossTabGuardIfOwned(token: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const raw = window.localStorage.getItem(VISIT_GUARD_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<StoredVisitGuard>;
    if (parsed.token === token) {
      window.localStorage.removeItem(VISIT_GUARD_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function isValidCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function parseNumericCount(value: unknown): number | null {
  if (isValidCount(value)) return Math.floor(value);
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

async function readSharedVisitCount(): Promise<number | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client
    .from(SITE_VISIT_COUNTER_TABLE)
    .select('visit_count')
    .eq('id', SITE_VISIT_COUNTER_ID)
    .single();

  if (error || !data) return null;
  return parseNumericCount((data as { visit_count?: unknown }).visit_count);
}

/**
 * Serializes cross-tab execution with the Web Locks API when available,
 * falling back cleanly to the localStorage write-and-confirm guard.
 */
async function withCrossTabLock<T>(task: () => Promise<T>): Promise<T> {
  const locks =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { locks?: LockManager }).locks
      : undefined;

  if (locks && typeof locks.request === 'function') {
    try {
      return await locks.request(VISIT_LOCK_NAME, task);
    } catch {
      // Fall back to unlocked execution with localStorage guard
    }
  }
  return task();
}

/**
 * Reads the approximate shared website visit count from Supabase.
 *
 * NOTE: This is an approximate visit counter, NOT a unique-visitor counter.
 * It uses a shared browser-level localStorage guard (30-minute window) and
 * the Web Locks API (when available) to prevent duplicate increments across
 * tabs opened within 30 minutes. It does NOT collect IP addresses, cookies,
 * device fingerprints, or personal data.
 *
 * Increments occur ONLY on the exact production origin:
 * `https://tempus-standalone.pages.dev`.
 */
export async function loadAndMaybeIncrementWebsiteVisits(options?: {
  origin?: string;
  nowMs?: number;
}): Promise<VisitorCounterResult> {
  if (inFlightPromise) {
    return inFlightPromise;
  }

  const run = async (): Promise<VisitorCounterResult> => {
    if (!isSupabaseConfigured()) {
      return { count: null, incremented: false, status: 'unconfigured' };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { count: null, incremented: false, status: 'offline' };
    }

    const client = getSupabaseClient();
    if (!client) {
      return { count: null, incremented: false, status: 'unconfigured' };
    }

    const nowMs = options?.nowMs ?? Date.now();
    const isProd = isProductionVisitorOrigin(options?.origin);

    return withCrossTabLock(async () => {
      const ownedToken = isProd ? tryAcquireCrossTabGuard(nowMs) : null;

      if (ownedToken) {
        try {
          const { data, error } = await client.rpc(INCREMENT_VISIT_RPC);
          const nextCount = parseNumericCount(data);
          if (!error && nextCount !== null) {
            return { count: nextCount, incremented: true, status: 'ready' };
          }
          // RPC failed — release our reservation so a later load can retry
          releaseCrossTabGuardIfOwned(ownedToken);
        } catch {
          releaseCrossTabGuardIfOwned(ownedToken);
        }
      }

      try {
        const readCount = await readSharedVisitCount();
        if (readCount !== null) {
          return { count: readCount, incremented: false, status: 'ready' };
        }
        return { count: null, incremented: false, status: 'error' };
      } catch {
        return { count: null, incremented: false, status: 'error' };
      }
    });
  };

  inFlightPromise = run().finally(() => {
    inFlightPromise = null;
  });

  return inFlightPromise;
}

/** Test utility to reset internal in-flight deduplication state. */
export function __resetVisitorCounterForTests(): void {
  inFlightPromise = null;
}
