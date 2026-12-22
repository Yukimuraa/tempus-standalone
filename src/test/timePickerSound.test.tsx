import { fireEvent, render, screen, within } from '@testing-library/react';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IosWheelTimePicker } from '../components/attendance/IosWheelTimePicker';
import { TempusDatabase } from '../db/database';
import {
  __resetTimePickerSoundForTests,
  isTimePickerSoundEnabled,
  playTimePickerTick,
  setTimePickerSoundEnabledCache,
  unlockTimePickerAudio,
} from '../services/timePickerSound';
import {
  createWorkspace,
  getWorkspacePreferences,
  updateWorkspaceTimePickerSound,
} from '../services/workspaceService';

function createMockAudioContext() {
  const start = vi.fn();
  const stop = vi.fn();
  const osc = {
    type: 'sine',
    frequency: {
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
    connect: vi.fn(),
    start,
    stop,
  };
  const gain = {
    gain: {
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
    connect: vi.fn(),
  };

  class MockAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    createOscillator = vi.fn(() => osc);
    createGain = vi.fn(() => gain);
    resume = vi.fn(async () => {});
  }

  return { MockAudioContext, start, stop };
}

describe('Phase 5: Time Picker Sound Enhancement', () => {
  let db: TempusDatabase;
  const originalAudioContext = (window as Window & { AudioContext?: unknown }).AudioContext;

  beforeEach(() => {
    __resetTimePickerSoundForTests();
    window.localStorage.clear();
    db = new TempusDatabase(`tempus-sound-test-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    (window as Window & { AudioContext?: unknown }).AudioContext = originalAudioContext;
    vi.useRealTimers();
    if (db.isOpen()) db.close();
    await Dexie.delete(db.name);
  });

  it('persists timePickerSoundEnabled ON/OFF preference in IndexedDB', async () => {
    const { workspace } = await createWorkspace({ name: 'Sound WS' }, db);

    await updateWorkspaceTimePickerSound(workspace.id, false, db);
    const prefsOff = await getWorkspacePreferences(workspace.id, db);
    expect(prefsOff?.timePickerSoundEnabled).toBe(false);

    await updateWorkspaceTimePickerSound(workspace.id, true, db);
    const prefsOn = await getWorkspacePreferences(workspace.id, db);
    expect(prefsOn?.timePickerSoundEnabled).toBe(true);
  });

  it('respects OFF setting immediately and prevents overlapping ticks during fast scrolling', () => {
    const { MockAudioContext, start } = createMockAudioContext();
    (window as Window & { AudioContext?: unknown }).AudioContext = MockAudioContext;

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));

    setTimePickerSoundEnabledCache(false);
    expect(isTimePickerSoundEnabled()).toBe(false);
    expect(playTimePickerTick()).toBe(false);
    expect(start).not.toHaveBeenCalled();

    setTimePickerSoundEnabledCache(true);
    expect(playTimePickerTick()).toBe(true);
    expect(start).toHaveBeenCalledTimes(1);

    // Immediate second call within cooldown should be throttled (no overlap)
    expect(playTimePickerTick()).toBe(false);
    expect(start).toHaveBeenCalledTimes(1);

    // After cooldown expires, next tick plays cleanly
    vi.advanceTimersByTime(60);
    expect(playTimePickerTick()).toBe(true);
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('handles browsers without AudioContext gracefully without throwing', () => {
    (window as Window & { AudioContext?: unknown }).AudioContext = undefined;
    (window as Window & { webkitAudioContext?: unknown }).webkitAudioContext = undefined;
    setTimePickerSoundEnabledCache(true);

    expect(() => playTimePickerTick()).not.toThrow();
    expect(playTimePickerTick()).toBe(false);
  });

  it('plays sound in IosWheelTimePicker only when selected value changes', () => {
    const { MockAudioContext, start } = createMockAudioContext();
    (window as Window & { AudioContext?: unknown }).AudioContext = MockAudioContext;
    setTimePickerSoundEnabledCache(true);

    const onChange = vi.fn();
    render(
      <IosWheelTimePicker
        label="Morning Time In"
        value="08:00"
        onChange={onChange}
      />,
    );

    const hourList = screen.getByRole('listbox', { name: 'Morning Time In hour' });

    // Clicking the already selected option ("08") must NOT play a tick
    const opt08 = within(hourList).getByRole('option', { name: '08' });
    fireEvent.click(opt08);
    expect(start).not.toHaveBeenCalled();

    // Moving to a different value via keyboard ArrowDown MUST play a tick
    fireEvent.keyDown(hourList, { key: 'ArrowDown' });
    expect(onChange).toHaveBeenCalledWith('09:00');
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('unlocks suspended/interrupted AudioContext on touchstart, primes silent buffer once, and reuses one context', async () => {
    const start = vi.fn();
    const stop = vi.fn();
    const silentStart = vi.fn();
    let ctorCalls = 0;

    class IosMockAudioContext {
      state: AudioContextState | 'interrupted' = 'suspended';
      currentTime = 0;
      destination = {};
      constructor() {
        ctorCalls += 1;
      }
      createOscillator = vi.fn(() => ({
        type: 'sine',
        frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect: vi.fn(),
        onended: null,
        start,
        stop,
      }));
      createGain = vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      }));
      createBuffer = vi.fn(() => ({}));
      createBufferSource = vi.fn(() => ({
        buffer: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        onended: null,
        start: silentStart,
      }));
      resume = vi.fn(async () => {
        this.state = 'running';
      });
    }

    (window as Window & { AudioContext?: unknown }).AudioContext = undefined;
    (window as Window & { webkitAudioContext?: unknown }).webkitAudioContext = IosMockAudioContext;
    setTimePickerSoundEnabledCache(true);

    const onChange = vi.fn();
    render(
      <IosWheelTimePicker
        label="Morning Time In"
        value="08:00"
        onChange={onChange}
      />,
    );

    const hourList = screen.getByRole('listbox', { name: 'Morning Time In hour' });
    fireEvent.touchStart(hourList);
    fireEvent.touchStart(hourList);
    expect(ctorCalls).toBe(1);
    expect(silentStart).toHaveBeenCalledTimes(1);

    // Wait for async resume promise to settle
    await Promise.resolve();
    expect(playTimePickerTick()).toBe(true);
    expect(start).toHaveBeenCalledTimes(1);
    expect(ctorCalls).toBe(1);

    // Simulate iOS backgrounding -> interrupted state
    const ctx = unlockTimePickerAudio();
    expect(ctx).not.toBeNull();
    if (ctx) {
      (ctx as unknown as { state: string }).state = 'interrupted';
    }
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 100);
    playTimePickerTick();
    await Promise.resolve();
    await Promise.resolve();
    expect(start).toHaveBeenCalledTimes(2);
    expect(ctorCalls).toBe(1);
  });

  it('does not create or unlock AudioContext when sound preference is OFF', () => {
    let ctorCalls = 0;
    class CountingAudioContext {
      state = 'suspended';
      constructor() {
        ctorCalls += 1;
      }
    }
    (window as Window & { AudioContext?: unknown }).AudioContext = CountingAudioContext;
    setTimePickerSoundEnabledCache(false);

    expect(unlockTimePickerAudio()).toBeNull();
    expect(ctorCalls).toBe(0);
  });
});
