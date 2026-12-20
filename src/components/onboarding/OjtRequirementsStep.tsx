import type { OjtRequirementsData } from '../../types/onboarding';
import styles from './OnboardingForms.module.css';

interface OjtRequirementsStepProps {
  value: OjtRequirementsData;
  errors: Record<string, string>;
  onChange: (next: OjtRequirementsData) => void;
  hideIntro?: boolean;
}

const HOUR_PRESETS = [240, 300, 480, 500, 600];

export function OjtRequirementsStep({
  value,
  errors,
  onChange,
  hideIntro = false,
}: OjtRequirementsStepProps) {
  const update = <K extends keyof OjtRequirementsData>(key: K, fieldValue: OjtRequirementsData[K]) => {
    onChange({ ...value, [key]: fieldValue });
  };

  return (
    <div className={styles.stepSection}>
      {!hideIntro && (
        <div className={styles.stepIntro}>
          <h2 className={styles.stepTitle}>OJT Requirements</h2>
          <p className={styles.stepDesc}>
            Set your target internship hours and planned timeline. You can adjust these anytime
            later from your OJT Profile without losing workspace data.
          </p>
        </div>
      )}

      <div className={styles.gridTwo}>
        <div className={`${styles.field} ${styles.gridFull}`}>
          <div className={styles.labelRow}>
            <label htmlFor="ojt-required-hours" className={styles.label}>
              Required OJT Hours <span className={styles.requiredMark}>*</span>
            </label>
          </div>
          <input
            id="ojt-required-hours"
            type="number"
            min={1}
            max={10000}
            step="any"
            value={Number.isFinite(value.requiredHours) ? value.requiredHours : ''}
            onChange={(event) => {
              const raw = event.target.value;
              update('requiredHours', raw === '' ? 0 : Number(raw));
            }}
            className={`${styles.input} ${
              errors['requirements.requiredHours'] ? styles.inputError : ''
            }`}
            placeholder="e.g., 600"
          />
          <div className={styles.presetRow} aria-label="Common OJT hour targets">
            {HOUR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => update('requiredHours', preset)}
                className={`${styles.presetChip} ${
                  value.requiredHours === preset ? styles.presetChipActive : ''
                }`}
              >
                {preset} hrs
              </button>
            ))}
          </div>
          {errors['requirements.requiredHours'] ? (
            <span className={styles.errorText} role="alert">
              {errors['requirements.requiredHours']}
            </span>
          ) : (
            <span className={styles.hint}>
              Stored as your configurable target across Tempus (default is 600 hours).
            </span>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="ojt-start-date" className={styles.label}>
            OJT Start Date <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="ojt-start-date"
            type="date"
            value={value.startDate}
            onChange={(event) => update('startDate', event.target.value)}
            className={`${styles.input} ${
              errors['requirements.startDate'] ? styles.inputError : ''
            }`}
          />
          {errors['requirements.startDate'] && (
            <span className={styles.errorText} role="alert">
              {errors['requirements.startDate']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="ojt-expected-end-date" className={styles.label}>
            Expected Completion Date <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="ojt-expected-end-date"
            type="date"
            value={value.expectedCompletionDate}
            min={value.startDate || undefined}
            onChange={(event) => update('expectedCompletionDate', event.target.value)}
            className={`${styles.input} ${
              errors['requirements.expectedCompletionDate'] ? styles.inputError : ''
            }`}
          />
          {errors['requirements.expectedCompletionDate'] && (
            <span className={styles.errorText} role="alert">
              {errors['requirements.expectedCompletionDate']}
            </span>
          )}
        </div>

        <div className={`${styles.field} ${styles.gridFull}`}>
          <div className={styles.labelRow}>
            <label htmlFor="ojt-additional-requirements" className={styles.label}>
              Additional OJT Requirements
            </label>
            <span className={styles.optionalBadge}>Optional</span>
          </div>
          <textarea
            id="ojt-additional-requirements"
            value={value.additionalRequirements}
            onChange={(event) => update('additionalRequirements', event.target.value)}
            className={styles.textarea}
            placeholder="e.g., Weekly reflection journal, signed MOA, mid-term evaluation form..."
          />
          <span className={styles.hint}>
            Keep track of extra deliverables or college submission rules.
          </span>
        </div>
      </div>
    </div>
  );
}
