import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import { EditAttendanceModal } from '../../components/attendance/EditAttendanceModal';
import { HolidayManagerModal } from '../../components/calendar/HolidayManagerModal';
import { Button } from '../../components/common/Button';
import { PageLayout } from '../../components/layout/PageLayout';
import { emitAttendanceUpdated, useAttendance } from '../../hooks/useAttendance';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  formatLocalTime,
  getNormalizedSessions,
} from '../../services/attendanceCalculations';
import {
  buildCalendarMonthGrid,
  calculateMonthlyCalendarSummary,
  classifyCalendarDay,
  evaluateDayAttendance,
  getMonthHeading,
  getScheduleForDate,
  getTodayLocalIso,
  parseLocalIsoDate,
  shiftMonth,
} from '../../services/calendarCalculations';
import { listCalendarHolidays } from '../../services/calendarService';
import {
  getTasksPreview,
  isJournalEntryEdited,
} from '../../services/journalCalculations';
import { listJournalEntries } from '../../services/journalService';
import { formatHours } from '../../services/scheduleCalculations';
import type { AttendanceRecord } from '../../types/attendance';
import {
  HOLIDAY_CATEGORY_LABELS,
  type CalendarHolidayRecord,
} from '../../types/calendar';
import type { JournalEntryRecord } from '../../types/journal';
import styles from './CalendarPage.module.css';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function CalendarPage() {
  const { workspace, workingSchedule } = useWorkspace();
  const { records, refresh: refreshAttendance } = useAttendance(workspace?.id ?? null);

  const todayIso = useMemo(() => getTodayLocalIso(), []);
  const initialDate = useMemo(() => parseLocalIsoDate(todayIso), [todayIso]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedDate, setSelectedDate] = useState<string | null>(todayIso);

  const [holidays, setHolidays] = useState<CalendarHolidayRecord[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntryRecord[]>([]);
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);

  const loadHolidays = useCallback(async () => {
    if (!workspace) return;
    try {
      const list = await listCalendarHolidays(workspace.id);
      setHolidays(list);
    } catch {
      setHolidays([]);
    }
  }, [workspace]);

  const loadJournals = useCallback(async () => {
    if (!workspace) return;
    try {
      const list = await listJournalEntries(workspace.id);
      setJournalEntries(list);
    } catch {
      setJournalEntries([]);
    }
  }, [workspace]);

  useEffect(() => {
    void loadHolidays();
    void loadJournals();
  }, [loadHolidays, loadJournals]);

  const gridCells = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonth, todayIso),
    [viewYear, viewMonth, todayIso],
  );

  const recordsByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of records) {
      if (!map.has(r.date)) map.set(r.date, r);
    }
    return map;
  }, [records]);

  const holidaysByDate = useMemo(() => {
    const map = new Map<string, CalendarHolidayRecord[]>();
    for (const h of holidays) {
      if (!h.isConfirmed) continue;
      const list = map.get(h.date) ?? [];
      list.push(h);
      map.set(h.date, list);
    }
    return map;
  }, [holidays]);

  const journalByDate = useMemo(() => {
    const map = new Map<string, JournalEntryRecord>();
    for (const entry of journalEntries) {
      if (!map.has(entry.date)) map.set(entry.date, entry);
    }
    return map;
  }, [journalEntries]);

  const summary = useMemo(
    () =>
      calculateMonthlyCalendarSummary(
        viewYear,
        viewMonth,
        workingSchedule?.schedule ?? null,
        records,
        holidays,
      ),
    [viewYear, viewMonth, workingSchedule, records, holidays],
  );

  if (!workspace) return null;

  const scheduleData = workingSchedule?.schedule ?? null;

  const handlePrevMonth = () => {
    const next = shiftMonth(viewYear, viewMonth, -1);
    setViewYear(next.year);
    setViewMonth(next.month);
  };

  const handleNextMonth = () => {
    const next = shiftMonth(viewYear, viewMonth, 1);
    setViewYear(next.year);
    setViewMonth(next.month);
  };

  const handleToday = () => {
    const now = parseLocalIsoDate(todayIso);
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDate(todayIso);
  };

  const selectedRecord = selectedDate ? recordsByDate.get(selectedDate) : undefined;
  const selectedHolidays = selectedDate ? holidaysByDate.get(selectedDate) ?? [] : [];
  const selectedJournal = selectedDate ? journalByDate.get(selectedDate) : undefined;
  const selectedSchedule = selectedDate ? getScheduleForDate(scheduleData, selectedDate) : null;
  const selectedAttendance = evaluateDayAttendance(selectedRecord);
  const selectedSessions = selectedRecord ? getNormalizedSessions(selectedRecord) : null;
  const selectedDateObj = selectedDate ? parseLocalIsoDate(selectedDate) : null;

  const openLogOrEdit = (rec: AttendanceRecord | undefined) => {
    setEditingRecord(rec ?? null);
    setEditModalOpen(true);
  };

  return (
    <PageLayout
      title="Calendar"
      description="View your OJT schedule, monthly attendance activity, and confirmed holidays."
      actions={
        <Button variant="secondary" size="sm" onClick={() => setHolidayModalOpen(true)}>
          <Flag size={15} aria-hidden="true" />
          <span>Manage Holidays</span>
        </Button>
      }
    >
      <div className={styles.stack}>
        {/* Monthly Summary Cards */}
        <div className={styles.kpiGrid}>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Days Attended</span>
            <span className={styles.kpiValue}>{summary.daysAttended}</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Completed Hours</span>
            <span className={`${styles.kpiValue} ${styles.kpiAccent}`}>
              {summary.completedHours} hrs
            </span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Scheduled Days</span>
            <span className={styles.kpiValue}>{summary.scheduledDays}</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Incomplete Days</span>
            <span className={styles.kpiValue}>{summary.incompleteDays}</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Holidays</span>
            <span className={styles.kpiValue}>{summary.holidaysCount}</span>
          </div>
        </div>

        {!scheduleData && (
          <div className={styles.noticeBanner} role="status">
            <span>
              No working schedule is configured yet. Set up your onboarding schedule to see
              scheduled working days on the calendar.
            </span>
            <Button to="/app/profile" variant="secondary" size="sm">
              Set Working Schedule
            </Button>
          </div>
        )}

        <div className={selectedDate ? styles.layoutGrid : undefined}>
          {/* Monthly Calendar Grid */}
          <section className={styles.calendarCard} aria-label="Monthly attendance calendar">
            <div className={styles.toolbar}>
              <h2 className={styles.monthTitle}>{getMonthHeading(viewYear, viewMonth)}</h2>
              <div className={styles.navGroup}>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="Previous month"
                  title="Previous month"
                  className={styles.navIconBtn}
                  onClick={handlePrevMonth}
                >
                  <ChevronLeft size={15} aria-hidden="true" />
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="Today"
                  title="Today"
                  className={styles.todayBtn}
                  onClick={handleToday}
                >
                  <span className={styles.todayLabelFull}>Today</span>
                  <span className={styles.todayLabelShort} aria-hidden="true">
                    T
                  </span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="Next month"
                  title="Next month"
                  className={styles.navIconBtn}
                  onClick={handleNextMonth}
                >
                  <ChevronRight size={15} aria-hidden="true" />
                </Button>
              </div>
            </div>

            <div className={styles.weekdayRow} role="row">
              {WEEKDAYS.map((day) => (
                <div key={day} className={styles.weekdayHead} role="columnheader">
                  {day}
                </div>
              ))}
            </div>

            <div className={styles.daysGrid} role="grid" aria-label="Calendar days">
              {gridCells.map((cell) => {
                const rec = recordsByDate.get(cell.date);
                const dayHolidays = holidaysByDate.get(cell.date) ?? [];
                const dayJournal = journalByDate.get(cell.date);
                const schedInfo = getScheduleForDate(scheduleData, cell.date);
                const attInfo = evaluateDayAttendance(rec);
                const status = classifyCalendarDay(schedInfo, attInfo, dayHolidays);
                const isSelected = selectedDate === cell.date;

                const statusLabel =
                  status === 'logged'
                    ? 'Logged'
                    : status === 'incomplete'
                      ? 'Incomplete'
                      : status === 'holiday'
                        ? 'Holiday'
                        : status === 'day_off'
                          ? 'Day Off'
                          : status === 'scheduled'
                            ? 'Scheduled'
                            : 'No activity';

                const journalAriaLabel = dayJournal
                  ? dayJournal.status === 'completed'
                    ? ', Journal Completed'
                    : ', Journal Draft'
                  : '';

                return (
                  <button
                    key={cell.date}
                    type="button"
                    aria-label={`${cell.date}, ${statusLabel}${dayHolidays.length > 0 && attInfo.hasRecord ? ', Holiday' : ''}${journalAriaLabel}`}
                    aria-pressed={isSelected}
                    className={[
                      styles.dayCell,
                      !cell.inCurrentMonth ? styles.dayCellOutside : '',
                      cell.isToday ? styles.dayCellToday : '',
                      isSelected ? styles.dayCellSelected : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => {
                      setSelectedDate(cell.date);
                      if (!cell.inCurrentMonth) {
                        const dt = parseLocalIsoDate(cell.date);
                        setViewYear(dt.getFullYear());
                        setViewMonth(dt.getMonth());
                      }
                    }}
                  >
                    <div className={styles.dayNumRow}>
                      <span className={styles.dayNum}>{cell.dayNumber}</span>
                      {cell.isToday && (
                        <span className={styles.todayDot} title="Today">
                          <span className={styles.todayDotFull}>Today</span>
                          <span className={styles.todayDotShort} aria-hidden="true">
                            T
                          </span>
                        </span>
                      )}
                    </div>

                    {status === 'logged' && (
                      <span className={`${styles.statusPill} ${styles.statusLogged}`}>
                        <CheckCircle2 size={10} aria-hidden="true" />
                        <span>{formatHours(attInfo.completedHours)}</span>
                      </span>
                    )}
                    {status === 'incomplete' && (
                      <span className={`${styles.statusPill} ${styles.statusIncomplete}`}>
                        <AlertCircle size={10} aria-hidden="true" />
                        <span>Incomplete</span>
                      </span>
                    )}
                    {status === 'scheduled' && (
                      <span className={`${styles.statusPill} ${styles.statusScheduled}`}>
                        <Clock size={10} aria-hidden="true" />
                        <span>Scheduled</span>
                      </span>
                    )}
                    {(status === 'holiday' || (attInfo.hasRecord && dayHolidays.length > 0)) && (
                      <span className={`${styles.statusPill} ${styles.statusHoliday}`}>
                        <Flag size={10} aria-hidden="true" />
                        <span>{dayHolidays[0]?.name ?? 'Holiday'}</span>
                      </span>
                    )}
                    {status === 'day_off' && (
                      <span className={`${styles.statusPill} ${styles.statusDayOff}`}>
                        <CalendarDays size={10} aria-hidden="true" />
                        <span>Day Off</span>
                      </span>
                    )}
                    {dayJournal && (
                      <span
                        className={`${styles.statusPill} ${
                          dayJournal.status === 'completed'
                            ? styles.statusJournalCompleted
                            : styles.statusJournalDraft
                        }`}
                      >
                        <BookOpen size={10} aria-hidden="true" />
                        <span>{dayJournal.status === 'completed' ? 'Journal' : 'Draft'}</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className={styles.legendRow} aria-label="Calendar status legend">
              <span className={`${styles.statusPill} ${styles.statusLogged}`}>
                <CheckCircle2 size={10} aria-hidden="true" />
                Logged
              </span>
              <span className={`${styles.statusPill} ${styles.statusIncomplete}`}>
                <AlertCircle size={10} aria-hidden="true" />
                Incomplete
              </span>
              <span className={`${styles.statusPill} ${styles.statusScheduled}`}>
                <Clock size={10} aria-hidden="true" />
                Scheduled
              </span>
              <span className={`${styles.statusPill} ${styles.statusHoliday}`}>
                <Flag size={10} aria-hidden="true" />
                Holiday
              </span>
              <span className={`${styles.statusPill} ${styles.statusDayOff}`}>
                <CalendarDays size={10} aria-hidden="true" />
                Day Off
              </span>
              <span className={`${styles.statusPill} ${styles.statusJournalCompleted}`}>
                <BookOpen size={10} aria-hidden="true" />
                Journal Completed
              </span>
              <span className={`${styles.statusPill} ${styles.statusJournalDraft}`}>
                <BookOpen size={10} aria-hidden="true" />
                Journal Draft
              </span>
            </div>
          </section>

          {/* Date Details Panel */}
          {selectedDate && selectedDateObj && (
            <aside className={styles.detailsCard} aria-label="Selected date details">
              <div className={styles.detailsHeader}>
                <div>
                  <h3 className={styles.detailsDate}>
                    {selectedDateObj.toLocaleDateString(undefined, {
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </h3>
                  <div className={styles.detailsWeekday}>
                    {selectedDateObj.toLocaleDateString(undefined, { weekday: 'long' })} ·{' '}
                    {selectedDate}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Close details"
                  onClick={() => setSelectedDate(null)}
                >
                  <X size={16} aria-hidden="true" />
                </Button>
              </div>

              <div className={styles.detailSection}>
                <span className={styles.detailLabel}>Schedule Status</span>
                <span className={styles.detailValue}>{selectedSchedule?.shiftLabel}</span>
                {selectedSchedule?.expectedHours !== null &&
                  selectedSchedule?.expectedHours !== undefined && (
                    <span className={styles.detailSub}>
                      Expected: {formatHours(selectedSchedule.expectedHours)}
                    </span>
                  )}
              </div>

              {selectedHolidays.length > 0 && (
                <div className={styles.detailSection}>
                  <span className={styles.detailLabel}>Holiday / Day Off</span>
                  {selectedHolidays.map((h) => (
                    <div key={h.id}>
                      <div className={styles.detailValue}>{h.name}</div>
                      <div className={styles.detailSub}>{HOLIDAY_CATEGORY_LABELS[h.category]}</div>
                    </div>
                  ))}
                  <span className={styles.detailSub}>
                    Holidays contribute 0 hrs unless you log actual attendance.
                  </span>
                </div>
              )}

              <div className={styles.detailSection}>
                <span className={styles.detailLabel}>Attendance</span>
                {selectedRecord && selectedSessions ? (
                  <>
                    <div className={styles.sessionGrid}>
                      <div>
                        <div className={styles.detailSub}>Morning</div>
                        <div className={styles.detailValue}>
                          {selectedSessions.morning.timeInAt
                            ? `${formatLocalTime(selectedSessions.morning.timeInAt)} – ${
                                selectedSessions.morning.timeOutAt
                                  ? formatLocalTime(selectedSessions.morning.timeOutAt)
                                  : 'Active'
                              }`
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className={styles.detailSub}>Afternoon</div>
                        <div className={styles.detailValue}>
                          {selectedSessions.afternoon.timeInAt
                            ? `${formatLocalTime(selectedSessions.afternoon.timeInAt)} – ${
                                selectedSessions.afternoon.timeOutAt
                                  ? formatLocalTime(selectedSessions.afternoon.timeOutAt)
                                  : 'Active'
                              }`
                            : '—'}
                        </div>
                      </div>
                    </div>
                    <div className={styles.detailSub}>
                      Completed Hours:{' '}
                      <strong>{formatHours(selectedAttendance.completedHours)}</strong>
                    </div>
                    {(selectedSessions.morning.taskAccomplished ||
                      selectedSessions.afternoon.taskAccomplished) && (
                      <div className={styles.detailSub}>
                        <strong>Tasks:</strong>{' '}
                        {[
                          selectedSessions.morning.taskAccomplished
                            ? `AM: ${selectedSessions.morning.taskAccomplished}`
                            : '',
                          selectedSessions.afternoon.taskAccomplished
                            ? `PM: ${selectedSessions.afternoon.taskAccomplished}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                  </>
                ) : (
                  <span className={styles.detailSub}>No attendance logged for this date.</span>
                )}
              </div>

              <div className={styles.detailSection}>
                <span className={styles.detailLabel}>Daily Journal</span>
                {selectedJournal ? (
                  <>
                    <div className={styles.journalMetaRow}>
                      <span
                        className={`${styles.statusPill} ${
                          selectedJournal.status === 'completed'
                            ? styles.statusJournalCompleted
                            : styles.statusJournalDraft
                        }`}
                      >
                        <BookOpen size={10} aria-hidden="true" />
                        <span>
                          {selectedJournal.status === 'completed' ? 'Completed' : 'Draft'}
                        </span>
                      </span>
                      {isJournalEntryEdited(selectedJournal) && (
                        <span className={styles.journalEditedBadge}>Edited</span>
                      )}
                    </div>
                    <span className={styles.detailSub}>
                      {getTasksPreview(selectedJournal.tasksPerformed, 110)}
                    </span>
                    <div>
                      <Button
                        to={`/app/journal?date=${selectedDate}`}
                        variant="secondary"
                        size="sm"
                      >
                        <BookOpen size={14} aria-hidden="true" />
                        <span>View Journal</span>
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <span className={styles.detailSub}>No journal entry for this date.</span>
                    <div>
                      <Button
                        to={`/app/journal?date=${selectedDate}`}
                        variant="secondary"
                        size="sm"
                      >
                        <BookOpen size={14} aria-hidden="true" />
                        <span>Create Journal Entry</span>
                      </Button>
                    </div>
                  </>
                )}
              </div>

              <div className={styles.detailActions}>
                {selectedRecord ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => openLogOrEdit(selectedRecord)}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    <span>Edit Attendance</span>
                  </Button>
                ) : (
                  <Button variant="accent" size="sm" onClick={() => openLogOrEdit(undefined)}>
                    <Plus size={14} aria-hidden="true" />
                    <span>Log Hours</span>
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setSelectedDate(null)}>
                  Close details
                </Button>
              </div>
            </aside>
          )}
        </div>
      </div>

      <HolidayManagerModal
        isOpen={holidayModalOpen}
        workspaceId={workspace.id}
        initialYear={viewYear}
        holidays={holidays}
        onClose={() => setHolidayModalOpen(false)}
        onChanged={loadHolidays}
      />

      <EditAttendanceModal
        isOpen={editModalOpen}
        record={editingRecord}
        workspaceId={workspace.id}
        schedule={scheduleData}
        onClose={() => {
          setEditModalOpen(false);
          setEditingRecord(null);
        }}
        onSaved={() => {
          setEditModalOpen(false);
          setEditingRecord(null);
          emitAttendanceUpdated();
          void refreshAttendance();
        }}
      />
    </PageLayout>
  );
}
