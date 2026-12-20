import styles from './IosSwitch.module.css';

interface IosSwitchProps {
  checked: boolean;
  onChange: (nextChecked: boolean) => void;
  disabled?: boolean;
  ariaLabel: string;
  title?: string;
  showStateText?: boolean;
}

export function IosSwitch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
  title,
  showStateText = true,
}: IosSwitchProps) {
  return (
    <div className={styles.wrapper}>
      {showStateText && (
        <span className={`${styles.label} ${checked ? styles.labelOn : ''}`}>
          {checked ? 'ON' : 'OFF'}
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        title={title}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`${styles.switch} ${checked ? styles.switchOn : ''}`}
      >
        <span className={styles.thumb} aria-hidden="true" />
      </button>
    </div>
  );
}
