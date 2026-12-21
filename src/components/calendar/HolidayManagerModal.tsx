import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '../common/Button';
import { getPhilippineHolidaySuggestions } from '../../data/philippineHolidays';
import {
  addCalendarHoliday,
  confirmSuggestedHolidays,
  deleteCalendarHoliday,
  updateCalendarHoliday,
} from '../../services/calendarService';
import {
  HOLIDAY_CATEGORY_LABELS,
  type CalendarHolidayRecord,
  type HolidayCategory,
} from '../../types/calendar';
import styles from './HolidayManagerModal.module.css';

interface HolidayManagerModalProps {
  isOpen: boolean;
  workspaceId: string;
  initialYear: number;
  holidays: CalendarHolidayRecord[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}

type ManagerTab = 'saved' | 'ph_suggestions';

const CATEGORY_OPTIONS: HolidayCategory[] = [
  'company_holiday',
  'school_holiday',
  'personal_day_off',
  'other',
  'regular_holiday',
  'special_non_working',
];

export function HolidayManagerModal({
  isOpen,
  workspaceId,
  initialYear,
  holidays,
  onClose,
  onChanged,
}: HolidayManagerModalProps) {
  const [tab, setTab] = useState<ManagerTab>('ph_suggestions');
  const [suggestionYear, setSuggestionYear] = useState(initialYear);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const [editingId, setEditingId] = useState<string | null>(null);
  const [date, setDate] = useState(`${initialYear}-01-01`);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<HolidayCategory>('company_holiday');
  const [notes, setNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const suggestions = useMemo(
    () => getPhilippineHolidaySuggestions(suggestionYear),
    [suggestionYear],
  );

  const existingKeys = useMemo(
    () => new Set(holidays.map((h) => `${h.date}:${h.category}`)),
    [holidays],
  );

  if (!isOpen) return null;

  const yearOptions = Array.from({ length: 6 }, (_, i) => initialYear - 1 + i);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setNotes('');
    setCategory('company_holiday');
  };

  const toggleSuggestion = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleConfirmSuggestions = async () => {
    const picked = suggestions.filter((s) => selectedKeys.has(`${s.date}:${s.category}`));
    if (picked.length === 0) {
      setFeedback({ type: 'error', message: 'Select at least one suggested holiday to confirm.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await confirmSuggestedHolidays(workspaceId, picked);
      setSelectedKeys(new Set());
      await onChanged();
      setFeedback({
        type: 'success',
        message: `Added ${res.added} confirmed holiday(s)${res.skipped > 0 ? ` (${res.skipped} duplicate skipped)` : ''}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to confirm holidays.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      if (editingId) {
        await updateCalendarHoliday(workspaceId, editingId, { date, name, category, notes });
        setFeedback({ type: 'success', message: 'Holiday entry updated.' });
      } else {
        await addCalendarHoliday(workspaceId, { date, name, category, notes, source: 'custom' });
        setFeedback({ type: 'success', message: 'Holiday / day off added.' });
      }
      resetForm();
      await onChanged();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save holiday entry.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      await deleteCalendarHoliday(workspaceId, id);
      if (editingId === id) resetForm();
      await onChanged();
      setFeedback({ type: 'success', message: 'Holiday entry deleted.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to delete holiday entry.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="holiday-manager-title"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div>
            <h2 id="holiday-manager-title" className={styles.title}>
              Manage Holidays &amp; Days Off
            </h2>
            <p className={styles.subtitle}>
              Review Philippine holiday suggestions or add your own company, school, or personal
              days off.
            </p>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close holiday manager"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.body}>
          <div className={styles.tabBar} role="tablist" aria-label="Holiday manager tabs">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'ph_suggestions'}
              className={`${styles.tabBtn} ${tab === 'ph_suggestions' ? styles.tabBtnActive : ''}`}
              onClick={() => setTab('ph_suggestions')}
            >
              PH Holiday Suggestions
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'saved'}
              className={`${styles.tabBtn} ${tab === 'saved' ? styles.tabBtnActive : ''}`}
              onClick={() => setTab('saved')}
            >
              Saved &amp; Custom ({holidays.length})
            </button>
          </div>

          {feedback && (
            <div
              className={`${styles.banner} ${
                feedback.type === 'success' ? styles.bannerSuccess : styles.bannerError
              }`}
              role={feedback.type === 'error' ? 'alert' : 'status'}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 size={16} aria-hidden="true" />
              ) : (
                <AlertTriangle size={16} aria-hidden="true" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {tab === 'ph_suggestions' && (
            <div className={styles.card}>
              <div className={styles.rowBetween}>
                <div className={styles.field}>
                  <label htmlFor="ph-holiday-year" className={styles.label}>
                    Year
                  </label>
                  <select
                    id="ph-holiday-year"
                    className={styles.select}
                    value={suggestionYear}
                    onChange={(e) => {
                      setSuggestionYear(Number(e.target.value));
                      setSelectedKeys(new Set());
                    }}
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                <Button
                  variant="accent"
                  size="sm"
                  disabled={busy || selectedKeys.size === 0}
                  onClick={() => void handleConfirmSuggestions()}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Confirm Selected ({selectedKeys.size})</span>
                </Button>
              </div>

              <p className={styles.itemMeta}>
                Suggestions are stored locally and never added automatically. Verify provisional
                dates against official proclamations before confirming.
              </p>

              <div className={styles.list}>
                {suggestions.map((s) => {
                  const key = `${s.date}:${s.category}`;
                  const alreadyAdded = existingKeys.has(key);
                  const checked = selectedKeys.has(key);

                  return (
                    <label key={key} className={styles.listItem} style={{ cursor: alreadyAdded ? 'default' : 'pointer' }}>
                      <div className={styles.listItemLeft}>
                        <input
                          type="checkbox"
                          disabled={alreadyAdded}
                          checked={alreadyAdded || checked}
                          onChange={() => toggleSuggestion(key)}
                          aria-label={`Select ${s.name}`}
                          style={{ marginTop: 3 }}
                        />
                        <div>
                          <div className={styles.itemName}>{s.name}</div>
                          <div className={styles.itemMeta}>
                            {s.date}
                            {s.note ? ` · ${s.note}` : ''}
                          </div>
                          <div className={styles.badgeRow}>
                            <span
                              className={`${styles.badge} ${
                                s.category === 'regular_holiday' ? styles.badgeRegular : ''
                              }`}
                            >
                              {HOLIDAY_CATEGORY_LABELS[s.category]}
                            </span>
                            {s.isProvisional && (
                              <span className={`${styles.badge} ${styles.badgeProvisional}`}>
                                Provisional
                              </span>
                            )}
                            {alreadyAdded && (
                              <span className={`${styles.badge} ${styles.badgeRegular}`}>
                                Confirmed
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'saved' && (
            <>
              <form className={styles.card} onSubmit={(e) => void handleSubmitCustom(e)}>
                <div className={styles.formGrid}>
                  <div className={styles.field}>
                    <label htmlFor="holiday-date" className={styles.label}>
                      Date
                    </label>
                    <input
                      id="holiday-date"
                      type="date"
                      className={styles.input}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      required
                    />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="holiday-category" className={styles.label}>
                      Category
                    </label>
                    <select
                      id="holiday-category"
                      className={styles.select}
                      value={category}
                      onChange={(e) => setCategory(e.target.value as HolidayCategory)}
                    >
                      {CATEGORY_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {HOLIDAY_CATEGORY_LABELS[c]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className={`${styles.field} ${styles.fieldFull}`}>
                    <label htmlFor="holiday-name" className={styles.label}>
                      Holiday / Day-Off Name
                    </label>
                    <input
                      id="holiday-name"
                      type="text"
                      className={styles.input}
                      placeholder="e.g., Company Foundation Day"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                  <div className={`${styles.field} ${styles.fieldFull}`}>
                    <label htmlFor="holiday-notes" className={styles.label}>
                      Notes (optional)
                    </label>
                    <input
                      id="holiday-notes"
                      type="text"
                      className={styles.input}
                      placeholder="Optional memo"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>
                </div>
                <div className={styles.rowBetween}>
                  {editingId ? (
                    <Button type="button" variant="ghost" size="sm" onClick={resetForm}>
                      Cancel Edit
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button type="submit" variant="primary" size="sm" disabled={busy}>
                    <Plus size={14} aria-hidden="true" />
                    <span>{editingId ? 'Update Entry' : 'Add Holiday / Day Off'}</span>
                  </Button>
                </div>
              </form>

              <div className={styles.list}>
                {holidays.length === 0 ? (
                  <div className={styles.empty}>No confirmed holidays or days off saved yet.</div>
                ) : (
                  holidays.map((h) => (
                    <div key={h.id} className={styles.listItem}>
                      <div>
                        <div className={styles.itemName}>{h.name}</div>
                        <div className={styles.itemMeta}>
                          {h.date}
                          {h.notes ? ` · ${h.notes}` : ''}
                        </div>
                        <div className={styles.badgeRow}>
                          <span
                            className={`${styles.badge} ${
                              h.category === 'regular_holiday' ? styles.badgeRegular : ''
                            }`}
                          >
                            {HOLIDAY_CATEGORY_LABELS[h.category]}
                          </span>
                          <span className={styles.badge}>
                            {h.source === 'ph_suggestion' ? 'PH Confirmed' : 'Custom'}
                          </span>
                        </div>
                      </div>
                      <div className={styles.actions}>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Edit ${h.name}`}
                          onClick={() => {
                            setEditingId(h.id);
                            setDate(h.date);
                            setName(h.name);
                            setCategory(h.category);
                            setNotes(h.notes ?? '');
                          }}
                        >
                          <Pencil size={13} aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete ${h.name}`}
                          onClick={() => void handleDelete(h.id)}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>

        <div className={styles.footer}>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
