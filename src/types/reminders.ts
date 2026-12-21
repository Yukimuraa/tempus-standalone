export type ReminderType = 'time_in' | 'time_out' | 'daily_journal' | 'ojt_progress';

export interface ReminderSettingsRecord {
  id: string;
  workspaceId: string;
  enabled: boolean;
  timeInEnabled: boolean;
  timeInMinutesBefore: number; // default 15
  timeOutEnabled: boolean;
  timeOutMinutesOffset: number; // default 0 (at shift end)
  dailyJournalEnabled: boolean;
  dailyJournalTime: string; // HH:mm, default '18:00'
  ojtProgressEnabled: boolean;
  ojtProgressDayOfWeek: number; // 0 = Sunday .. 6 = Saturday, default 0
  ojtProgressTime: string; // HH:mm, default '18:00'
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  workspaceId: string;
  type: ReminderType;
  dedupeKey: string;
  title: string;
  description: string;
  route: string;
  scheduledFor: string; // ISO string
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface TempusBackupReminderSettings {
  enabled: boolean;
  timeInEnabled: boolean;
  timeInMinutesBefore: number;
  timeOutEnabled: boolean;
  timeOutMinutesOffset: number;
  dailyJournalEnabled: boolean;
  dailyJournalTime: string;
  ojtProgressEnabled: boolean;
  ojtProgressDayOfWeek: number;
  ojtProgressTime: string;
  createdAt: string;
  updatedAt: string;
}

export interface TempusBackupNotification {
  id: string;
  type: ReminderType;
  dedupeKey: string;
  title: string;
  description: string;
  route: string;
  scheduledFor: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface TempusBackupReminders {
  settings: TempusBackupReminderSettings | null;
  notifications: TempusBackupNotification[];
}
