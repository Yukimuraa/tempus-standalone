import { useState } from 'react';
import { Bell, Send } from 'lucide-react';
import { useReminders } from '../../hooks/useReminders';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  showBrowserNotification,
  type BrowserNotificationPermissionState,
} from '../../services/reminderService';
import { IosSwitch } from '../attendance/IosSwitch';
import { Button } from '../common/Button';
import styles from './RemindersSettingsSection.module.css';

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function RemindersSettingsSection() {
  const { workspace, workingSchedule } = useWorkspace();
  const { settings, updateSettings } = useReminders(
    workspace?.id ?? null,
    workingSchedule?.schedule ?? null,
  );

  const [permission, setPermission] = useState<BrowserNotificationPermissionState>(() =>
    getBrowserNotificationPermission(),
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!workspace) return null;

  const handleRequestPermission = async () => {
    setFeedback(null);
    const next = await requestBrowserNotificationPermission();
    setPermission(next);
    if (next === 'granted') {
      setFeedback('Browser notifications enabled.');
    } else if (next === 'denied') {
      setFeedback('Notifications are blocked by your browser settings. In-app reminders remain active.');
    } else if (next === 'unsupported') {
      setFeedback('This browser does not support desktop notifications. In-app reminders remain active.');
    }
  };

  const handleTestNotification = () => {
    const shown = showBrowserNotification(
      'Tempus Test Notification',
      'Your local reminder notifications are working properly.',
    );
    if (shown) {
      setFeedback('Test browser notification sent.');
    } else {
      setFeedback(
        'Browser notification permission is not granted yet. In-app reminders will appear in the notification bell.',
      );
    }
  };

  const permissionLabel =
    permission === 'granted'
      ? 'Allowed'
      : permission === 'denied'
        ? 'Blocked'
        : permission === 'unsupported'
          ? 'Not supported'
          : 'Not requested';

  return (
    <section className={styles.card} aria-labelledby="reminders-settings-heading">
      <div className={styles.headerRow}>
        <div className={styles.titleGroup}>
          <h2 id="reminders-settings-heading" className={styles.title}>
            Reminders &amp; Notifications
          </h2>
          <p className={styles.desc}>
            Local attendance, journal, and progress reminders using your saved working schedule.
          </p>
        </div>
        <div className={styles.rowSwitch}>
          <IosSwitch
            checked={settings.enabled}
            onChange={(enabled) => void updateSettings({ enabled })}
            ariaLabel="Enable reminders"
          />
        </div>
      </div>

      <div className={styles.rows}>
        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <span className={styles.rowTitle}>Time In Reminder</span>
            <span className={styles.rowDesc}>
              Reminds you before your scheduled fixed shift begins (skips holidays &amp; days off).
            </span>
          </div>
          <div className={styles.rowExtras}>
            <label className={styles.inlineLabel}>
              <span>Min before</span>
              <input
                type="number"
                min={0}
                max={120}
                aria-label="Time In minutes before shift"
                className={`${styles.input} ${styles.numberInput}`}
                value={settings.timeInMinutesBefore}
                onChange={(e) =>
                  void updateSettings({
                    timeInMinutesBefore: Math.max(0, Math.min(120, Number(e.target.value) || 0)),
                  })
                }
              />
            </label>
          </div>
          <div className={styles.rowSwitch}>
            <IosSwitch
              checked={settings.timeInEnabled}
              onChange={(timeInEnabled) => void updateSettings({ timeInEnabled })}
              ariaLabel="Time In Reminder"
            />
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <span className={styles.rowTitle}>Time Out Reminder</span>
            <span className={styles.rowDesc}>
              Reminds you at shift end if you have not logged your Time Out yet.
            </span>
          </div>
          <div className={styles.rowSwitch}>
            <IosSwitch
              checked={settings.timeOutEnabled}
              onChange={(timeOutEnabled) => void updateSettings({ timeOutEnabled })}
              ariaLabel="Time Out Reminder"
            />
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <span className={styles.rowTitle}>Daily Journal Reminder</span>
            <span className={styles.rowDesc}>
              Encourages completing today’s Daily Journal (skipped once completed).
            </span>
          </div>
          <div className={styles.rowExtras}>
            <input
              type="time"
              aria-label="Daily Journal reminder time"
              className={styles.input}
              value={settings.dailyJournalTime}
              onChange={(e) => void updateSettings({ dailyJournalTime: e.target.value })}
            />
          </div>
          <div className={styles.rowSwitch}>
            <IosSwitch
              checked={settings.dailyJournalEnabled}
              onChange={(dailyJournalEnabled) => void updateSettings({ dailyJournalEnabled })}
              ariaLabel="Daily Journal Reminder"
            />
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <span className={styles.rowTitle}>OJT Progress Reminder</span>
            <span className={styles.rowDesc}>
              Weekly reminder to review your completed hours and remaining target.
            </span>
          </div>
          <div className={styles.rowExtras}>
            <select
              aria-label="OJT Progress reminder day"
              className={styles.select}
              value={settings.ojtProgressDayOfWeek}
              onChange={(e) =>
                void updateSettings({ ojtProgressDayOfWeek: Number(e.target.value) })
              }
            >
              {WEEKDAYS.map((day, idx) => (
                <option key={day} value={idx}>
                  {day}
                </option>
              ))}
            </select>
            <input
              type="time"
              aria-label="OJT Progress reminder time"
              className={styles.input}
              value={settings.ojtProgressTime}
              onChange={(e) => void updateSettings({ ojtProgressTime: e.target.value })}
            />
          </div>
          <div className={styles.rowSwitch}>
            <IosSwitch
              checked={settings.ojtProgressEnabled}
              onChange={(ojtProgressEnabled) => void updateSettings({ ojtProgressEnabled })}
              ariaLabel="OJT Progress Reminder"
            />
          </div>
        </div>
      </div>

      <div className={styles.permissionRow}>
        <span className={styles.permissionPill}>
          <Bell size={12} aria-hidden="true" />
          Browser permission: {permissionLabel}
        </span>
        <div className={styles.actionRow}>
          {permission !== 'granted' && permission !== 'unsupported' && (
            <Button variant="secondary" size="sm" onClick={() => void handleRequestPermission()}>
              Request Notification Permission
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={handleTestNotification}>
            <Send size={13} aria-hidden="true" />
            <span>Send Test Notification</span>
          </Button>
        </div>
      </div>

      {permission === 'default' && (
        <p className={styles.note}>
          Tempus requests browser permission only when you click the button above so it can show
          system alerts for due reminders while the app is open.
        </p>
      )}
      {permission === 'denied' && (
        <p className={styles.note}>
          Browser notification permission is currently denied. To receive system alerts, allow
          notifications for this site in your browser settings. In-app reminders remain active in
          the notification bell.
        </p>
      )}

      {feedback && (
        <div role="status" className={styles.feedback}>
          {feedback}
        </div>
      )}

      <p className={styles.note}>
        Reminders run locally while Tempus is open in your browser. Desktop push notifications are
        not guaranteed when the browser is completely closed or your device is offline.
      </p>
    </section>
  );
}
