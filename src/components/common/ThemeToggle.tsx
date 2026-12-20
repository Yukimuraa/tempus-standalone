import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import type { ThemePreference } from '../../types/theme';
import styles from './ThemeToggle.module.css';

interface ThemeToggleProps {
  variant?: 'compact' | 'segmented';
}

const OPTIONS: Array<{ value: ThemePreference; label: string; Icon: typeof Sun }> = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
];

export function ThemeToggle({ variant = 'compact' }: ThemeToggleProps) {
  const { preference, resolvedTheme, setPreference, cycleTheme } = useTheme();

  if (variant === 'segmented') {
    return (
      <div className={styles.segmentedGroup} role="radiogroup" aria-label="Color theme preference">
        {OPTIONS.map(({ value, label, Icon }) => {
          const isSelected = preference === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => setPreference(value)}
              className={`${styles.segmentOption} ${isSelected ? styles.segmentOptionActive : ''}`}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  const nextLabel = resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';

  return (
    <button
      type="button"
      onClick={cycleTheme}
      className={styles.compactButton}
      aria-label={nextLabel}
      title={nextLabel}
    >
      {resolvedTheme === 'dark' ? (
        <Sun size={18} aria-hidden="true" />
      ) : (
        <Moon size={18} aria-hidden="true" />
      )}
    </button>
  );
}
