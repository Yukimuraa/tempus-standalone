const SOUND_PREF_STORAGE_KEY = 'tempus-time-picker-sound';
const MIN_TICK_INTERVAL_MS = 45;

let cachedEnabled: boolean | null = null;
let sharedAudioContext: AudioContext | null = null;
let lastTickTimestamp = 0;

function readCachedStorage(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SOUND_PREF_STORAGE_KEY);
      if (raw === 'true') return true;
      if (raw === 'false') return false;
    }
  } catch {
    // Ignore storage access errors
  }
  return true;
}

export function isTimePickerSoundEnabled(): boolean {
  if (cachedEnabled === null) {
    cachedEnabled = readCachedStorage();
  }
  return cachedEnabled;
}

export function setTimePickerSoundEnabledCache(enabled: boolean): void {
  cachedEnabled = enabled;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SOUND_PREF_STORAGE_KEY, String(enabled));
    }
  } catch {
    // Ignore storage write errors
  }
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    return sharedAudioContext;
  }
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    sharedAudioContext = new Ctor();
    return sharedAudioContext;
  } catch {
    return null;
  }
}

/**
 * Plays a short, subtle, original synthesized tactile tick using the Web Audio API.
 * Safe in browsers without AudioContext or before user interaction unlock.
 * Respects the persisted ON/OFF preference and prevents overlapping ticks.
 */
export function playTimePickerTick(overrideEnabled?: boolean): boolean {
  const enabled = overrideEnabled ?? isTimePickerSoundEnabled();
  if (!enabled) return false;

  const nowMs = Date.now();
  if (nowMs - lastTickTimestamp < MIN_TICK_INTERVAL_MS) {
    return false;
  }

  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {
        // Autoplay policy blocked resume — ignore silently
      });
    }

    const startTime = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    // Original soft wooden-click synthesis (short sine-to-triangle decay)
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(1180, startTime);
    oscillator.frequency.exponentialRampToValueAtTime(420, startTime + 0.018);

    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.linearRampToValueAtTime(0.055, startTime + 0.002);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.022);

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.start(startTime);
    oscillator.stop(startTime + 0.026);
    lastTickTimestamp = nowMs;
    return true;
  } catch {
    return false;
  }
}

/** Test utility to reset internal throttle and cached state. */
export function __resetTimePickerSoundForTests(): void {
  cachedEnabled = null;
  lastTickTimestamp = 0;
  sharedAudioContext = null;
}
