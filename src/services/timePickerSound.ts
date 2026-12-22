const SOUND_PREF_STORAGE_KEY = 'tempus-time-picker-sound';
const MIN_TICK_INTERVAL_MS = 45;

let cachedEnabled: boolean | null = null;
let sharedAudioContext: AudioContext | null = null;
let lastTickTimestamp = 0;
let isResumeInFlight = false;
let unlockedForCurrentContext = false;

type AudioContextStateWithInterrupted = AudioContextState | 'interrupted';

function isContextPaused(ctx: AudioContext): boolean {
  const state = ctx.state as AudioContextStateWithInterrupted;
  return state === 'suspended' || state === 'interrupted';
}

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
    unlockedForCurrentContext = false;
    return sharedAudioContext;
  } catch {
    return null;
  }
}

/**
 * Plays a 1-sample silent buffer synchronously inside a user gesture so
 * iOS Safari and installed Home Screen PWAs unlock the hardware audio channel.
 */
function primeSilentBuffer(ctx: AudioContext): void {
  if (unlockedForCurrentContext) return;
  if (typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') {
    return;
  }
  try {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.onended = () => {
      try {
        source.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };
    source.start(0);
    unlockedForCurrentContext = true;
  } catch {
    // Ignore priming failures on restricted browsers
  }
}

function resumeContextSafely(ctx: AudioContext): Promise<void> | null {
  if (!isContextPaused(ctx) || typeof ctx.resume !== 'function') {
    return null;
  }
  try {
    const result = ctx.resume();
    if (result && typeof result.then === 'function') {
      return result.catch(() => {
        // Autoplay policy blocked resume — ignore silently
      });
    }
  } catch {
    // Ignore synchronous resume errors
  }
  return null;
}

function synthesizeTick(ctx: AudioContext): boolean {
  try {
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

    oscillator.onended = () => {
      try {
        oscillator.disconnect();
        gainNode.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };

    oscillator.start(startTime);
    oscillator.stop(startTime + 0.026);
    lastTickTimestamp = Date.now();
    return true;
  } catch {
    return false;
  }
}

/**
 * Call synchronously inside a user gesture (touchstart, pointerdown, click, keydown)
 * to create/resume the shared AudioContext and prime iOS Safari / Home Screen PWAs.
 */
export function unlockTimePickerAudio(overrideEnabled?: boolean): AudioContext | null {
  const enabled = overrideEnabled ?? isTimePickerSoundEnabled();
  if (!enabled) return null;

  const ctx = getOrCreateAudioContext();
  if (!ctx) return null;

  if (isContextPaused(ctx)) {
    unlockedForCurrentContext = false;
    void resumeContextSafely(ctx);
  }
  primeSilentBuffer(ctx);
  return ctx;
}

/**
 * Plays a short, subtle, original synthesized tactile tick using the Web Audio API.
 * Safe in browsers without AudioContext or before user interaction unlock.
 * Handles iOS Safari / PWA 'suspended' and 'interrupted' states cleanly.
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

  if (isContextPaused(ctx)) {
    unlockedForCurrentContext = false;
    const resumePromise = resumeContextSafely(ctx);
    primeSilentBuffer(ctx);

    if (resumePromise && !isResumeInFlight) {
      isResumeInFlight = true;
      void resumePromise.then(() => {
        isResumeInFlight = false;
        if (
          (overrideEnabled ?? isTimePickerSoundEnabled()) &&
          ctx.state === 'running' &&
          Date.now() - lastTickTimestamp >= MIN_TICK_INTERVAL_MS
        ) {
          synthesizeTick(ctx);
        }
      });
    }
    return false;
  }

  return synthesizeTick(ctx);
}

/** Test utility to reset internal throttle and cached state. */
export function __resetTimePickerSoundForTests(): void {
  cachedEnabled = null;
  lastTickTimestamp = 0;
  sharedAudioContext = null;
  isResumeInFlight = false;
  unlockedForCurrentContext = false;
}
