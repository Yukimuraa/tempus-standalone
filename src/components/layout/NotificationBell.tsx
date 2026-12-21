import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useReminders } from '../../hooks/useReminders';
import { useWorkspace } from '../../hooks/useWorkspace';
import styles from './NotificationBell.module.css';

function formatNotifDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function NotificationBell() {
  const { workspace, workingSchedule } = useWorkspace();
  const navigate = useNavigate();
  const { notifications, unreadCount, setRead, markAllRead, clearAll } = useReminders(
    workspace?.id ?? null,
    workingSchedule?.schedule ?? null,
  );

  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setConfirmClear(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setConfirmClear(false);
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  if (!workspace) return null;

  return (
    <div className={styles.wrapper} ref={containerRef}>
      <button
        type="button"
        className={styles.bellBtn}
        aria-label={
          unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Notifications"
        onClick={() => {
          setOpen((prev) => !prev);
          setConfirmClear(false);
        }}
      >
        <Bell size={18} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className={styles.badge} aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className={styles.panel}
          role="dialog"
          aria-label="Notifications panel"
        >
          <div className={styles.header}>
            <span className={styles.title}>
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </span>
            <div className={styles.headerActions}>
              {unreadCount > 0 && (
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() => void markAllRead()}
                >
                  <CheckCheck size={13} style={{ display: 'inline', marginRight: 3 }} aria-hidden="true" />
                  Mark all read
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  className={`${styles.linkBtn} ${styles.dangerLinkBtn}`}
                  aria-label="Clear notifications"
                  onClick={() => setConfirmClear(true)}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className={styles.list}>
            {notifications.length === 0 ? (
              <div className={styles.empty}>
                <Bell size={22} aria-hidden="true" />
                <span>No notifications yet.</span>
              </div>
            ) : (
              notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.item} ${!item.isRead ? styles.itemUnread : ''}`}
                  onClick={() => {
                    void setRead(item.id, true);
                    setOpen(false);
                    navigate(item.route);
                  }}
                >
                  <div className={styles.itemTop}>
                    <span className={styles.itemTitle}>
                      {!item.isRead && <span className={styles.unreadDot} aria-label="Unread" />}
                      {item.title}
                    </span>
                    <span className={styles.itemTime}>{formatNotifDate(item.createdAt)}</span>
                  </div>
                  <span className={styles.itemDesc}>{item.description}</span>
                </button>
              ))
            )}
          </div>

          {confirmClear && (
            <div className={styles.confirmBar} role="alertdialog" aria-label="Confirm clear history">
              <span>Clear all notification history?</span>
              <div className={styles.confirmActions}>
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() => setConfirmClear(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={`${styles.linkBtn} ${styles.dangerLinkBtn}`}
                  onClick={() => {
                    void clearAll();
                    setConfirmClear(false);
                  }}
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className={styles.footer}>
            <button
              type="button"
              className={styles.linkBtn}
              onClick={() => {
                setOpen(false);
                navigate('/app/settings');
              }}
            >
              Reminder Settings
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
