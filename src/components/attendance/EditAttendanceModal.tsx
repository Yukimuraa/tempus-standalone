import React, { useEffect, useState } from 'react';
import { AlertTriangle, Sun, Sunset, X } from 'lucide-react';
import {
  combineLocalDateAndTime,
  formatAttendanceDate,
  getNormalizedSessions,
  isoToLocalTimeInput,
  secondsToDisplayHours,
  toLocalDateString,
} from '../../services/attendanceCalculations';
import {
  correctAttendanceRecord,
  createManualAttendanceRecord,
} from '../../services/attendanceService';
import { formatHours } from '../../services/scheduleCalculations';
import type { AttendanceRecord } from '../../types/attendance';
import type { WorkingScheduleData } from '../../types/onboarding';
import { Button } from '../common/Button';
import { IosSwitch } from './IosSwitch';
import { IosWheelTimePicker } from './IosWheelTimePicker';
import styles from './AttendanceComponents.module.css';

interface EditAttendanceModalProps {
  isOpen: boolean;
  record: AttendanceRecord | null;
  workspaceId: string;
  schedule: WorkingScheduleData | null;
  onClose: () => void;
  onSaved: (record: AttendanceRecord) => void;
}

function computePreviewSeconds(date: string, inTime: string, outTime: string): number {
  if (!inTime || !outTime) return 0;
  const inIso = combineLocalDateAndTime(date, inTime);
  const outIso = combineLocalDateAndTime(date, outTime);
  if (!inIso || !outIso) return 0;
  const diff = Math.floor((Date.parse(outIso) - Date.parse(inIso)) / 1000);
  return diff > 0 ? diff : 0;
}

export function EditAttendanceModal({
  isOpen,
  record,
  workspaceId,
  schedule,
  onClose,
  onSaved,
}: EditAttendanceModalProps) {
  const isEditing = Boolean(record);

  const [date, setDate] = useState(() => toLocalDateString());

  const [morningEnabled, setMorningEnabled] = useState(true);
  const [morningIn, setMorningIn] = useState('08:00');
  const [morningOut, setMorningOut] = useState('12:00');
  const [morningTask, setMorningTask] = useState('');

  const [afternoonEnabled, setAfternoonEnabled] = useState(true);
  const [afternoonIn, setAfternoonIn] = useState('13:00');
  const [afternoonOut, setAfternoonOut] = useState('17:00');
  const [afternoonTask, setAfternoonTask] = useState('');

  const [initialTimes, setInitialTimes] = useState({
    morningIn: '',
    morningOut: '',
    afternoonIn: '',
    afternoonOut: '',
  });

  const [reason, setReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setReason('');
    setError(null);
    setIsSaving(false);

    if (record) {
      const { morning, afternoon } = getNormalizedSessions(record);
      const mIn = isoToLocalTimeInput(morning.timeInAt);
      const mOut = isoToLocalTimeInput(morning.timeOutAt);
      const aIn = isoToLocalTimeInput(afternoon.timeInAt);
      const aOut = isoToLocalTimeInput(afternoon.timeOutAt);

      setDate(record.date);
      setMorningEnabled(Boolean(mIn || mOut));
      setMorningIn(mIn || '08:00');
      setMorningOut(mOut || '12:00');
      setMorningTask(morning.taskAccomplished);

      setAfternoonEnabled(Boolean(aIn || aOut));
      setAfternoonIn(aIn || '13:00');
      setAfternoonOut(aOut || '17:00');
      setAfternoonTask(afternoon.taskAccomplished);

      setInitialTimes({
        morningIn: mIn,
        morningOut: mOut,
        afternoonIn: aIn,
        afternoonOut: aOut,
      });
    } else {
      setDate(toLocalDateString());
      setMorningEnabled(true);
      setMorningIn('08:00');
      setMorningOut('12:00');
      setMorningTask('');

      setAfternoonEnabled(true);
      setAfternoonIn('13:00');
      setAfternoonOut('17:00');
      setAfternoonTask('');

      setInitialTimes({
        morningIn: '',
        morningOut: '',
        afternoonIn: '',
        afternoonOut: '',
      });
    }
  }, [isOpen, record]);

  if (!isOpen) return null;

  const effMorningIn = morningEnabled ? morningIn : '';
  const effMorningOut = morningEnabled ? morningOut : '';
  const effAfternoonIn = afternoonEnabled ? afternoonIn : '';
  const effAfternoonOut = afternoonEnabled ? afternoonOut : '';

  const timesChanged =
    isEditing &&
    (effMorningIn !== initialTimes.morningIn ||
      effMorningOut !== initialTimes.morningOut ||
      effAfternoonIn !== initialTimes.afternoonIn ||
      effAfternoonOut !== initialTimes.afternoonOut);

  const morningPreview = computePreviewSeconds(date, effMorningIn, effMorningOut);
  const afternoonPreview = computePreviewSeconds(date, effAfternoonIn, effAfternoonOut);
  const totalPreview = morningPreview + afternoonPreview;

  const handleToggleMorning = (checked: boolean) => {
    setMorningEnabled(checked);
    if (checked) {
      if (!morningIn) setMorningIn('08:00');
      if (!morningOut) setMorningOut('12:00');
    }
  };

  const handleToggleAfternoon = (checked: boolean) => {
    setAfternoonEnabled(checked);
    if (checked) {
      if (!afternoonIn) setAfternoonIn('13:00');
      if (!afternoonOut) setAfternoonOut('17:00');
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!morningEnabled && !afternoonEnabled) {
      setError('Please enable at least the Morning or Afternoon session.');
      return;
    }

    if (timesChanged && reason.trim().length < 3) {
      setError('Please provide a correction reason (at least 3 characters) when changing times.');
      return;
    }

    if (effMorningOut && !effMorningIn) {
      setError('Morning Time In is required when Morning Time Out is set.');
      return;
    }
    if (effAfternoonOut && !effAfternoonIn) {
      setError('Afternoon Time In is required when Afternoon Time Out is set.');
      return;
    }

    const mInIso = effMorningIn ? combineLocalDateAndTime(date, effMorningIn) : null;
    const mOutIso = effMorningOut ? combineLocalDateAndTime(date, effMorningOut) : null;
    const aInIso = effAfternoonIn ? combineLocalDateAndTime(date, effAfternoonIn) : null;
    const aOutIso = effAfternoonOut ? combineLocalDateAndTime(date, effAfternoonOut) : null;

    if (mInIso && mOutIso && Date.parse(mOutIso) <= Date.parse(mInIso)) {
      setError('Morning Time Out must be later than Morning Time In.');
      return;
    }
    if (aInIso && aOutIso && Date.parse(aOutIso) <= Date.parse(aInIso)) {
      setError('Afternoon Time Out must be later than Afternoon Time In.');
      return;
    }

    const normalized = record ? getNormalizedSessions(record) : null;

    setIsSaving(true);
    try {
      const payload = {
        date,
        morning: {
          timeInAt: mInIso,
          timeOutAt: mOutIso,
          breaks: normalized && mInIso && mOutIso ? normalized.morning.breaks : [],
          taskAccomplished: morningTask,
        },
        afternoon: {
          timeInAt: aInIso,
          timeOutAt: aOutIso,
          breaks: normalized && aInIso && aOutIso ? normalized.afternoon.breaks : [],
          taskAccomplished: afternoonTask,
        },
        reason: isEditing
          ? timesChanged
            ? reason.trim()
            : reason.trim() || 'Updated Task Accomplished'
          : 'Logged training hours',
      };

      const result =
        isEditing && record
          ? await correctAttendanceRecord(workspaceId, record.id, payload, schedule)
          : await createManualAttendanceRecord(workspaceId, payload, schedule);

      onSaved(result.record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save training record.');
      setIsSaving(false);
    }
  };

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-attendance-title"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div className={styles.dialog} style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()}>
        <div className={styles.dialogHeader}>
          <div>
            <h2 id="edit-attendance-title" className={styles.dialogTitle}>
              {isEditing ? 'Edit Training Record' : 'Log Training Hours'}
            </h2>
            <p className={styles.dialogSubtitle}>
              {isEditing
                ? `${formatAttendanceDate(record!.date)} · Adjust recorded times, sessions, and tasks.`
                : 'Record your actual attendance times and tasks accomplished.'}
            </p>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form className={styles.dialogForm} onSubmit={(e) => void handleSubmit(e)}>
          <div className={styles.dialogBody}>
            {!isEditing && (
              <div className={styles.field}>
                <label htmlFor="log-training-date" className={styles.label}>
                  Training Date
                </label>
                <input
                  id="log-training-date"
                  type="date"
                  className={styles.input}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </div>
            )}

            {/* Morning Session Toggle Card */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 14px',
                borderRadius: 14,
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Sun size={18} aria-hidden="true" />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text-primary)' }}>
                    Morning Session
                  </div>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      color: morningEnabled ? 'var(--accent-text)' : 'var(--text-muted)',
                    }}
                  >
                    {morningEnabled
                      ? `Enabled (${formatHours(secondsToDisplayHours(morningPreview))})`
                      : 'Disabled'}
                  </div>
                </div>
              </div>
              <IosSwitch
                checked={morningEnabled}
                onChange={handleToggleMorning}
                ariaLabel="Enable Morning Session"
                showStateText={false}
              />
            </div>

            {morningEnabled && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                  padding: 16,
                  borderRadius: 16,
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                }}
              >
                <div className={styles.sectionHeader}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 800, color: 'var(--text-primary)' }}>
                    <Sun size={16} aria-hidden="true" style={{ color: 'var(--accent)' }} />
                    <span>Morning</span>
                  </span>
                </div>

                <IosWheelTimePicker
                  label="Morning Time In"
                  value={morningIn}
                  defaultWhenSet="08:00"
                  onChange={setMorningIn}
                />
                <IosWheelTimePicker
                  label="Morning Time Out"
                  value={morningOut}
                  defaultWhenSet="12:00"
                  onChange={setMorningOut}
                />

                <div className={styles.field}>
                  <label htmlFor="edit-morning-task" className={styles.label}>
                    Morning Task Accomplished
                  </label>
                  <textarea
                    id="edit-morning-task"
                    className={styles.textarea}
                    value={morningTask}
                    onChange={(e) => setMorningTask(e.target.value)}
                    placeholder="Describe work accomplished in the morning session..."
                  />
                </div>
              </div>
            )}

            {/* Afternoon Session Toggle Card */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 14px',
                borderRadius: 14,
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Sunset size={18} aria-hidden="true" />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text-primary)' }}>
                    Afternoon Session
                  </div>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      color: afternoonEnabled ? 'var(--accent-text)' : 'var(--text-muted)',
                    }}
                  >
                    {afternoonEnabled
                      ? `Enabled (${formatHours(secondsToDisplayHours(afternoonPreview))})`
                      : 'Disabled'}
                  </div>
                </div>
              </div>
              <IosSwitch
                checked={afternoonEnabled}
                onChange={handleToggleAfternoon}
                ariaLabel="Enable Afternoon Session"
                showStateText={false}
              />
            </div>

            {afternoonEnabled && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                  padding: 16,
                  borderRadius: 16,
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                }}
              >
                <div className={styles.sectionHeader}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 800, color: 'var(--text-primary)' }}>
                    <Sunset size={16} aria-hidden="true" style={{ color: 'var(--accent)' }} />
                    <span>Afternoon</span>
                  </span>
                </div>

                <IosWheelTimePicker
                  label="Afternoon Time In"
                  value={afternoonIn}
                  defaultWhenSet="13:00"
                  onChange={setAfternoonIn}
                />
                <IosWheelTimePicker
                  label="Afternoon Time Out"
                  value={afternoonOut}
                  defaultWhenSet="17:00"
                  onChange={setAfternoonOut}
                />

                <div className={styles.field}>
                  <label htmlFor="edit-afternoon-task" className={styles.label}>
                    Afternoon Task Accomplished
                  </label>
                  <textarea
                    id="edit-afternoon-task"
                    className={styles.textarea}
                    value={afternoonTask}
                    onChange={(e) => setAfternoonTask(e.target.value)}
                    placeholder="Describe work accomplished in the afternoon session..."
                  />
                </div>
              </div>
            )}

            {/* Actual Rendered Hours Card */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 16px',
                borderRadius: 14,
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                  Actual Rendered Hours
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  AM: {formatHours(secondsToDisplayHours(morningPreview))} + PM:{' '}
                  {formatHours(secondsToDisplayHours(afternoonPreview))}
                </div>
              </div>
              <span style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--accent-text)' }}>
                {formatHours(secondsToDisplayHours(totalPreview))}
              </span>
            </div>

            {isEditing && (
              <div className={styles.field}>
                <label htmlFor="edit-reason" className={styles.label}>
                  Correction Reason {timesChanged ? '(required)' : '(optional)'}
                </label>
                <input
                  id="edit-reason"
                  type="text"
                  className={styles.input}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Adjusted recorded Time Out"
                  required={timesChanged}
                />
              </div>
            )}

            {error && (
              <div className={styles.errorBox} role="alert">
                <AlertTriangle size={17} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className={styles.dialogFooter}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                Total Rendered Today
              </span>
              <span style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--accent-text)' }}>
                {formatHours(secondsToDisplayHours(totalPreview))}
              </span>
            </div>
            <div className={styles.footerRight}>
              <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="submit" variant="accent" size="sm" disabled={isSaving}>
                {isSaving ? 'Saving…' : 'Save Training Record'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
