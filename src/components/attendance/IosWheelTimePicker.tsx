import React, { useCallback, useEffect, useRef } from 'react';
import { Clock } from 'lucide-react';
import { playTimePickerTick, unlockTimePickerAudio } from '../../services/timePickerSound';
import styles from './IosWheelTimePicker.module.css';

const ITEM_HEIGHT = 36;
const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const MERIDIEMS: Array<'AM' | 'PM'> = ['AM', 'PM'];

export function to12HourValue(time24: string): {
  hourIdx: number;
  minuteIdx: number;
  meridiemIdx: number;
} {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time24.trim());
  if (!match) {
    return { hourIdx: 7, minuteIdx: 0, meridiemIdx: 0 }; // 08:00 AM default
  }
  const h24 = Number(match[1]);
  const m = Number(match[2]);
  const meridiemIdx = h24 >= 12 ? 1 : 0;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    hourIdx: h12 - 1,
    minuteIdx: m,
    meridiemIdx,
  };
}

export function from12HourValue(hourIdx: number, minuteIdx: number, meridiemIdx: number): string {
  const h12 = (Math.max(0, Math.min(11, hourIdx)) + 1);
  const m = Math.max(0, Math.min(59, minuteIdx));
  const isPm = meridiemIdx === 1;
  let h24 = h12 % 12;
  if (isPm) h24 += 12;
  return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface WheelColumnProps {
  label: string;
  items: string[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
}

function WheelColumn({ label, items, selectedIndex, onSelectIndex }: WheelColumnProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const isProgrammaticRef = useRef(false);

  const scrollToIndex = useCallback(
    (index: number, behavior: ScrollBehavior = 'smooth') => {
      const el = scrollerRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(items.length - 1, index));
      isProgrammaticRef.current = true;
      if (typeof el.scrollTo === 'function') {
        el.scrollTo({ top: clamped * ITEM_HEIGHT, behavior });
      } else {
        el.scrollTop = clamped * ITEM_HEIGHT;
      }
      window.setTimeout(() => {
        isProgrammaticRef.current = false;
      }, 120);
    },
    [items.length],
  );

  // Sync scroll position when selectedIndex changes externally
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const targetTop = selectedIndex * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      scrollToIndex(selectedIndex, 'auto');
    }
  }, [selectedIndex, scrollToIndex]);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
      }
    };
  }, []);

  const handleScroll = () => {
    if (isProgrammaticRef.current) return;
    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = window.setTimeout(() => {
      const el = scrollerRef.current;
      if (!el) return;
      const idx = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT)));
      if (idx !== selectedIndex) {
        playTimePickerTick();
        onSelectIndex(idx);
      }
    }, 60);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    unlockTimePickerAudio();
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = Math.min(items.length - 1, selectedIndex + 1);
      if (next !== selectedIndex) {
        playTimePickerTick();
        onSelectIndex(next);
        scrollToIndex(next, 'smooth');
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = Math.max(0, selectedIndex - 1);
      if (prev !== selectedIndex) {
        playTimePickerTick();
        onSelectIndex(prev);
        scrollToIndex(prev, 'smooth');
      }
    } else if (event.key === 'Home') {
      event.preventDefault();
      if (selectedIndex !== 0) {
        playTimePickerTick();
        onSelectIndex(0);
        scrollToIndex(0, 'smooth');
      }
    } else if (event.key === 'End') {
      event.preventDefault();
      const last = items.length - 1;
      if (selectedIndex !== last) {
        playTimePickerTick();
        onSelectIndex(last);
        scrollToIndex(last, 'smooth');
      }
    }
  };

  return (
    <div
      ref={scrollerRef}
      className={styles.column}
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-activedescendant={`${label.replace(/\s+/g, '-')}-opt-${selectedIndex}`}
      onScroll={handleScroll}
      onKeyDown={handleKeyDown}
      onTouchStart={() => unlockTimePickerAudio()}
      onPointerDown={() => unlockTimePickerAudio()}
      onMouseDown={() => unlockTimePickerAudio()}
    >
      <div className={styles.spacer} aria-hidden="true" />
      {items.map((item, idx) => {
        const dist = Math.abs(idx - selectedIndex);
        const className = [
          styles.item,
          dist === 0 ? styles.itemSelected : dist === 1 ? styles.itemNear : styles.itemFar,
        ].join(' ');

        return (
          <div
            key={item}
            id={`${label.replace(/\s+/g, '-')}-opt-${idx}`}
            role="option"
            aria-selected={dist === 0}
            className={className}
            onClick={() => {
              unlockTimePickerAudio();
              if (idx !== selectedIndex) {
                playTimePickerTick();
              }
              onSelectIndex(idx);
              scrollToIndex(idx, 'smooth');
            }}
          >
            {item}
          </div>
        );
      })}
      <div className={styles.spacer} aria-hidden="true" />
    </div>
  );
}

interface IosWheelTimePickerProps {
  label: string;
  value: string; // HH:MM (24-hour) or '' when empty
  defaultWhenSet?: string;
  allowClear?: boolean;
  onChange: (nextTime24: string) => void;
}

export function IosWheelTimePicker({
  label,
  value,
  defaultWhenSet = '08:00',
  allowClear = true,
  onChange,
}: IosWheelTimePickerProps) {
  if (!value) {
    return (
      <div className={styles.container}>
        <div className={styles.headerRow}>
          <span className={styles.titleGroup}>
            <Clock size={13} aria-hidden="true" />
            <span>{label}</span>
          </span>
        </div>
        <div className={styles.emptyBanner}>
          <span>No time recorded</span>
          <button
            type="button"
            className={styles.setBtn}
            onClick={() => {
              unlockTimePickerAudio();
              onChange(defaultWhenSet);
            }}
          >
            Set Time
          </button>
        </div>
      </div>
    );
  }

  const { hourIdx, minuteIdx, meridiemIdx } = to12HourValue(value);

  return (
    <div className={styles.container}>
      <div className={styles.headerRow}>
        <span className={styles.titleGroup}>
          <Clock size={13} aria-hidden="true" />
          <span>{label}</span>
        </span>
        {allowClear && (
          <button
            type="button"
            className={styles.clearBtn}
            onClick={() => onChange('')}
            aria-label={`Clear ${label}`}
          >
            Clear
          </button>
        )}
      </div>

      <div className={styles.pickerCard} data-testid={`wheel-picker-${label.toLowerCase().replace(/\s+/g, '-')}`}>
        <div className={styles.columnHeaders} aria-hidden="true">
          <span className={styles.colHeader}>HR</span>
          <span />
          <span className={styles.colHeader}>MIN</span>
          <span className={styles.colHeader}>AM/PM</span>
        </div>

        <div className={styles.wheelStage}>
          <div className={styles.selectionOverlay} aria-hidden="true">
            <div className={styles.selectionPill} />
            <span className={styles.selectionColon}>:</span>
            <div className={styles.selectionPill} />
            <div className={styles.selectionPill} />
          </div>

          <WheelColumn
            label={`${label} hour`}
            items={HOURS}
            selectedIndex={hourIdx}
            onSelectIndex={(nextHourIdx) =>
              onChange(from12HourValue(nextHourIdx, minuteIdx, meridiemIdx))
            }
          />

          <div aria-hidden="true" />

          <WheelColumn
            label={`${label} minute`}
            items={MINUTES}
            selectedIndex={minuteIdx}
            onSelectIndex={(nextMinuteIdx) =>
              onChange(from12HourValue(hourIdx, nextMinuteIdx, meridiemIdx))
            }
          />

          <WheelColumn
            label={`${label} period`}
            items={MERIDIEMS}
            selectedIndex={meridiemIdx}
            onSelectIndex={(nextMeridiemIdx) =>
              onChange(from12HourValue(hourIdx, minuteIdx, nextMeridiemIdx))
            }
          />

          <div className={styles.fadeTop} aria-hidden="true" />
          <div className={styles.fadeBottom} aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
