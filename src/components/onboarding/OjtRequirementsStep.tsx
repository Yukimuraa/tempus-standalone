import { useEffect, useState } from 'react';
import { CalendarDays, Info } from 'lucide-react';
import { estimateOjtTimeline } from '../../services/scheduleCalculations';
import type { OjtRequirementsData, WorkingScheduleData } from '../../types/onboarding';
import styles from './OnboardingForms.module.css';

interface OjtRequirementsStepProps {
  value: OjtRequirementsData;
  schedule?: WorkingScheduleData | null;
  errors: Record<string, string>;
  onChange: (next: OjtRequirementsData) => void;
  hideIntro?: boolean;
}

const HOUR_PRESETS = [240, 300, 480, 500, 600];
const NUMERIC_INPUT_PATTERN = /^\d*(\.\d*)?$/;

function formatHoursForInput(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '';
  return String(hours);
}

export function OjtRequirementsStep({
  value,
  schedule = null,
  errors,
  onChange,
  hideIntro = false,
}: OjtRequirementsStepProps) {
  const [hoursInput, setHoursInput] = useState<string>(() =>
    formatHoursForInput(value.requiredHours),
  );

  // Sync external updates (e.g., preset chip click or restored draft) without overriding empty editing state
  useEffect(() => {
    const parsedLocal = hoursInput.trim() === '' ? 0 : Number(hoursInput);
    const normalizedExternal = Number.isFinite(value.requiredHours) ? value.requiredHours : 0;
    if (parsedLocal !== normalizedExternal) {
      setHoursInput(formatHoursForInput(normalizedExternal));
    }
  }, [value.requiredHours]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = <K extends keyof OjtRequirementsData>(
    key: K,
    fieldValue: OjtRequirementsData[K],
  ) => {
    onChange({ ...value, [key]: fieldValue });
  };

  const handleHoursChange = (raw: string) => {
    // Allow clearing completely or typing positive decimal digits only
    if (!NUMERIC_INPUT_PATTERN.test(raw)) {
      return;
    }
    setHoursInput(raw);
    if (raw === '' || raw === '.') {
      update('requiredHours', 0);
      return;
    }
    const numeric = Number(raw);
    update('requiredHours', Number.isFinite(numeric) ? numeric : 0);
  };

  const timeline = estimateOjtTimeline(value.requiredHours, value.startDate, schedule);

  return (
    <div className={styles.stepSection}>
      {!hideIntro && (
        <div className={styles.stepIntro}>
          <h2 className={styles.stepTitle}>OJT Requirements</h2>
          <p className={styles.stepDesc}>
            Set your target internship hours and starting date. Tempus estimates your target
            completion date automatically from your working schedule.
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
            type="text"
            inputMode="decimal"
            value={hoursInput}
            onChange={(event) => handleHoursChange(event.target.value)}
            className={`${styles.input} ${
              errors['requirements.requiredHours'] ? styles.inputError : ''
            }`}
            placeholder="e.g., 600"
            aria-required="true"
            autoComplete="off"
          />
          <div className={styles.presetRow} aria-label="Common OJT hour targets">
            {HOUR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setHoursInput(String(preset));
                  update('requiredHours', preset);
                }}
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

        <div className={`${styles.field} ${styles.gridFull}`}>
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

        {/* Automatic Estimated Timeline Preview */}
        <div
          className={`${styles.timelinePreview} ${styles.gridFull}`}
          role="region"
          aria-label="Estimated Timeline Preview"
        >
          <div className={styles.timelineHeader}>
            <CalendarDays size={16} className={styles.timelineIcon} aria-hidden="true" />
            <h3 className={styles.timelineTitle}>Estimated Timeline Preview</h3>
          </div>

          {timeline.status === 'ready' ? (
            <>
              <div className={styles.timelineGrid}>
                <div className={styles.timelineStat}>
                  <span className={styles.timelineStatLabel}>Starting Date</span>
                  <span className={styles.timelineStatValue}>{timeline.startingDateLabel}</span>
                </div>
                <div className={styles.timelineStat}>
                  <span className={styles.timelineStatLabel}>Total Training Days</span>
                  <span className={styles.timelineStatValue}>
                    {timeline.totalTrainingDays}{' '}
                    {timeline.totalTrainingDays === 1 ? 'day' : 'days'}
                  </span>
                </div>
                <div className={styles.timelineStat}>
                  <span className={styles.timelineStatLabel}>Estimated Duration</span>
                  <span className={styles.timelineStatValue}>{timeline.durationLabel}</span>
                </div>
                <div className={styles.timelineStat}>
                  <span className={styles.timelineStatLabel}>Estimated Target Completion</span>
                  <span className={`${styles.timelineStatValue} ${styles.timelineAccent}`}>
                    {timeline.estimatedCompletionLabel}
                  </span>
                </div>
              </div>
              {timeline.note && <p className={styles.timelineNote}>{timeline.note}</p>}
            </>
          ) : (
            <div className={styles.timelineFallback}>
              <Info size={15} className={styles.timelineIcon} aria-hidden="true" />
              <span>{timeline.note}</span>
            </div>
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
