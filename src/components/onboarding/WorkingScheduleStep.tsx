import {
  calculateScheduleSummary,
  evaluateDayShift,
  formatHours,
} from '../../services/scheduleCalculations';
import {
  DAYS_OF_WEEK,
  type DayOfWeek,
  type DayScheduleConfig,
  type WorkingScheduleData,
} from '../../types/onboarding';
import styles from './OnboardingForms.module.css';

interface WorkingScheduleStepProps {
  value: WorkingScheduleData;
  errors: Record<string, string>;
  onChange: (next: WorkingScheduleData) => void;
  hideIntro?: boolean;
}

export function WorkingScheduleStep({
  value,
  errors,
  onChange,
  hideIntro = false,
}: WorkingScheduleStepProps) {
  const summary = calculateScheduleSummary(value);

  const toggleDay = (day: DayOfWeek) => {
    const current = value.days[day];
    onChange({
      ...value,
      days: {
        ...value.days,
        [day]: {
          ...current,
          enabled: !current.enabled,
        },
      },
    });
  };

  const updateDayConfig = (day: DayOfWeek, patch: Partial<DayScheduleConfig>) => {
    onChange({
      ...value,
      days: {
        ...value.days,
        [day]: {
          ...value.days[day],
          ...patch,
        },
      },
    });
  };

  const handleToggleCustomDaily = (checked: boolean) => {
    if (checked) {
      // Seed custom rows from current default values so users can tweak individual days easily
      const seededDays = { ...value.days };
      for (const { key } of DAYS_OF_WEEK) {
        seededDays[key] = {
          ...seededDays[key],
          timeIn: value.defaultTimeIn,
          timeOut: value.defaultTimeOut,
          breakDurationMinutes: value.defaultBreakMinutes,
          deductBreak: value.deductBreak,
        };
      }
      onChange({
        ...value,
        useCustomDailySchedules: true,
        days: seededDays,
      });
    } else {
      onChange({
        ...value,
        useCustomDailySchedules: false,
      });
    }
  };

  const enabledDayOptions = DAYS_OF_WEEK.filter(({ key }) => value.days[key].enabled);

  return (
    <div className={styles.stepSection}>
      {!hideIntro && (
        <div className={styles.stepIntro}>
          <h2 className={styles.stepTitle}>Working Schedule</h2>
          <p className={styles.stepDesc}>
            Configure whether your OJT follows a fixed daily shift or flexible hours, select your
            working days, and control lunch/break deduction.
          </p>
        </div>
      )}

      <div className={styles.field}>
        <span className={styles.label}>
          Schedule Type <span className={styles.requiredMark}>*</span>
        </span>
        <div className={styles.typeGrid} role="radiogroup" aria-label="Working schedule type">
          <button
            type="button"
            role="radio"
            aria-checked={value.scheduleType === 'fixed'}
            onClick={() => onChange({ ...value, scheduleType: 'fixed' })}
            className={`${styles.typeCard} ${
              value.scheduleType === 'fixed' ? styles.typeCardActive : ''
            }`}
          >
            <span className={styles.typeTitle}>Fixed Schedule</span>
            <span className={styles.typeDesc}>
              Regular time-in and time-out with calculated daily and weekly working hours.
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={value.scheduleType === 'flexible'}
            onClick={() => onChange({ ...value, scheduleType: 'flexible' })}
            className={`${styles.typeCard} ${
              value.scheduleType === 'flexible' ? styles.typeCardActive : ''
            }`}
          >
            <span className={styles.typeTitle}>Flexible Schedule</span>
            <span className={styles.typeDesc}>
              Output-based or shifting hours without requiring fixed daily arrival/departure times.
            </span>
          </button>
        </div>
      </div>

      <div className={styles.field}>
        <span className={styles.label}>
          Working Days <span className={styles.requiredMark}>*</span>
        </span>
        <div className={styles.daysRow} role="group" aria-label="Select working days">
          {DAYS_OF_WEEK.map(({ key, label, shortLabel }) => {
            const active = value.days[key].enabled;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                aria-label={label}
                onClick={() => toggleDay(key)}
                className={`${styles.dayButton} ${active ? styles.dayButtonActive : ''}`}
              >
                {shortLabel}
              </button>
            );
          })}
        </div>
        {errors['schedule.days'] ? (
          <span className={styles.errorText} role="alert">
            {errors['schedule.days']}
          </span>
        ) : (
          <span className={styles.hint}>
            Unselected days are excluded from scheduled working days and weekly hour totals.
          </span>
        )}
      </div>

      {value.scheduleType === 'fixed' ? (
        <>
          {!value.useCustomDailySchedules && (
            <div className={styles.gridTwo}>
              <div className={styles.field}>
                <label htmlFor="schedule-time-in" className={styles.label}>
                  Daily Time-In <span className={styles.requiredMark}>*</span>
                </label>
                <input
                  id="schedule-time-in"
                  type="time"
                  value={value.defaultTimeIn}
                  onChange={(event) =>
                    onChange({ ...value, defaultTimeIn: event.target.value })
                  }
                  className={`${styles.input} ${
                    errors['schedule.defaultTimeIn'] ? styles.inputError : ''
                  }`}
                />
                {errors['schedule.defaultTimeIn'] && (
                  <span className={styles.errorText} role="alert">
                    {errors['schedule.defaultTimeIn']}
                  </span>
                )}
              </div>

              <div className={styles.field}>
                <label htmlFor="schedule-time-out" className={styles.label}>
                  Daily Time-Out <span className={styles.requiredMark}>*</span>
                </label>
                <input
                  id="schedule-time-out"
                  type="time"
                  value={value.defaultTimeOut}
                  onChange={(event) =>
                    onChange({ ...value, defaultTimeOut: event.target.value })
                  }
                  className={`${styles.input} ${
                    errors['schedule.defaultTimeOut'] ? styles.inputError : ''
                  }`}
                />
                {errors['schedule.defaultTimeOut'] && (
                  <span className={styles.errorText} role="alert">
                    {errors['schedule.defaultTimeOut']}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className={styles.gridTwo}>
            {!value.useCustomDailySchedules && (
              <div className={styles.field}>
                <label htmlFor="schedule-break-minutes" className={styles.label}>
                  Lunch / Break Duration (minutes)
                </label>
                <input
                  id="schedule-break-minutes"
                  type="number"
                  min={0}
                  max={720}
                  step={5}
                  value={Number.isFinite(value.defaultBreakMinutes) ? value.defaultBreakMinutes : 0}
                  onChange={(event) =>
                    onChange({
                      ...value,
                      defaultBreakMinutes:
                        event.target.value === '' ? 0 : Number(event.target.value),
                    })
                  }
                  className={`${styles.input} ${
                    errors['schedule.defaultBreakMinutes'] ? styles.inputError : ''
                  }`}
                />
                {errors['schedule.defaultBreakMinutes'] && (
                  <span className={styles.errorText} role="alert">
                    {errors['schedule.defaultBreakMinutes']}
                  </span>
                )}
              </div>
            )}

            <div className={value.useCustomDailySchedules ? styles.gridFull : styles.field}>
              <label className={styles.toggleCard}>
                <input
                  type="checkbox"
                  checked={value.deductBreak}
                  onChange={(event) =>
                    onChange({ ...value, deductBreak: event.target.checked })
                  }
                />
                <span>
                  <span className={styles.toggleTitle}>Deduct Break From Working Hours</span>
                  <span className={styles.toggleDesc}>
                    When enabled, lunch/break minutes are subtracted from daily shift duration.
                  </span>
                </span>
              </label>
            </div>
          </div>

          <label className={styles.toggleCard}>
            <input
              type="checkbox"
              checked={value.useCustomDailySchedules}
              onChange={(event) => handleToggleCustomDaily(event.target.checked)}
            />
            <span>
              <span className={styles.toggleTitle}>Customize Schedule Per Day</span>
              <span className={styles.toggleDesc}>
                Enable if certain days (e.g., half-day Saturdays) have different shift times or
                break durations.
              </span>
            </span>
          </label>

          {value.useCustomDailySchedules && enabledDayOptions.length > 0 && (
            <div className={styles.customDaysList}>
              {enabledDayOptions.map(({ key, label }) => {
                const dayConfig = value.days[key];
                const evaluation = evaluateDayShift(dayConfig);
                const dayError = errors[`schedule.days.${key}`];
                return (
                  <div key={key} className={styles.customDayCard}>
                    <div className={styles.customDayHeader}>
                      <span className={styles.customDayName}>{label}</span>
                      <span className={styles.customDayHours}>
                        {evaluation.isValid
                          ? formatHours(evaluation.netMinutes / 60)
                          : 'Invalid shift'}
                      </span>
                    </div>
                    <div className={styles.customDayControls}>
                      <div className={styles.field}>
                        <label htmlFor={`day-${key}-in`} className={styles.label}>
                          Time-In
                        </label>
                        <input
                          id={`day-${key}-in`}
                          type="time"
                          value={dayConfig.timeIn}
                          onChange={(event) =>
                            updateDayConfig(key, { timeIn: event.target.value })
                          }
                          className={styles.input}
                        />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor={`day-${key}-out`} className={styles.label}>
                          Time-Out
                        </label>
                        <input
                          id={`day-${key}-out`}
                          type="time"
                          value={dayConfig.timeOut}
                          onChange={(event) =>
                            updateDayConfig(key, { timeOut: event.target.value })
                          }
                          className={styles.input}
                        />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor={`day-${key}-break`} className={styles.label}>
                          Break (min)
                        </label>
                        <input
                          id={`day-${key}-break`}
                          type="number"
                          min={0}
                          max={720}
                          step={5}
                          value={
                            Number.isFinite(dayConfig.breakDurationMinutes)
                              ? dayConfig.breakDurationMinutes
                              : 0
                          }
                          onChange={(event) =>
                            updateDayConfig(key, {
                              breakDurationMinutes:
                                event.target.value === '' ? 0 : Number(event.target.value),
                            })
                          }
                          className={styles.input}
                        />
                      </div>
                      <label className={styles.inlineCheckbox}>
                        <input
                          type="checkbox"
                          checked={dayConfig.deductBreak}
                          onChange={(event) =>
                            updateDayConfig(key, { deductBreak: event.target.checked })
                          }
                        />
                        <span>Deduct break</span>
                      </label>
                    </div>
                    {dayError && (
                      <span className={styles.errorText} role="alert">
                        {dayError}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <div className={styles.labelRow}>
              <label htmlFor="flex-break-minutes" className={styles.label}>
                Typical Break Duration (minutes)
              </label>
              <span className={styles.optionalBadge}>Optional</span>
            </div>
            <input
              id="flex-break-minutes"
              type="number"
              min={0}
              max={720}
              step={5}
              value={Number.isFinite(value.defaultBreakMinutes) ? value.defaultBreakMinutes : 0}
              onChange={(event) =>
                onChange({
                  ...value,
                  defaultBreakMinutes: event.target.value === '' ? 0 : Number(event.target.value),
                })
              }
              className={`${styles.input} ${
                errors['schedule.defaultBreakMinutes'] ? styles.inputError : ''
              }`}
            />
            {errors['schedule.defaultBreakMinutes'] && (
              <span className={styles.errorText} role="alert">
                {errors['schedule.defaultBreakMinutes']}
              </span>
            )}
          </div>

          <div className={styles.field}>
            <label className={styles.toggleCard}>
              <input
                type="checkbox"
                checked={value.deductBreak}
                onChange={(event) =>
                  onChange({ ...value, deductBreak: event.target.checked })
                }
              />
              <span>
                <span className={styles.toggleTitle}>Deduct Break by Default</span>
                <span className={styles.toggleDesc}>
                  Saves your preference for future attendance calculations.
                </span>
              </span>
            </label>
          </div>
        </div>
      )}

      <div className={styles.summaryPanel} aria-live="polite">
        <div className={styles.summaryStat}>
          <span className={styles.summaryStatLabel}>Working Days</span>
          <span className={styles.summaryStatValue}>
            {summary.workingDaysCount} {summary.workingDaysCount === 1 ? 'day' : 'days'} / week
          </span>
        </div>
        <div className={styles.summaryStat}>
          <span className={styles.summaryStatLabel}>Daily Average</span>
          <span className={styles.summaryStatValue}>
            {summary.averageDailyHours !== null ? formatHours(summary.averageDailyHours) : 'Flexible'}
          </span>
        </div>
        <div className={styles.summaryStat}>
          <span className={styles.summaryStatLabel}>Weekly Total</span>
          <span className={styles.summaryStatValue}>
            {summary.weeklyWorkingHours !== null ? formatHours(summary.weeklyWorkingHours) : 'Flexible'}
          </span>
        </div>
      </div>
    </div>
  );
}
