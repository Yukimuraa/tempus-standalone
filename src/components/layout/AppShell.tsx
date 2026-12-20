import { useState } from 'react';
import { X } from 'lucide-react';
import { Outlet } from 'react-router-dom';
import type { WorkspaceRecord } from '../../types/workspace';
import { Button } from '../common/Button';
import { MobileBottomNav } from './MobileBottomNav';
import { Sidebar } from './Sidebar';
import { TopNavigation } from './TopNavigation';
import styles from './AppShell.module.css';

interface AppShellProps {
  workspace: WorkspaceRecord;
}

export function AppShell({ workspace }: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  return (
    <div className={styles.shell}>
      <TopNavigation
        workspace={workspace}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
      />

      <div className={styles.body}>
        <Sidebar collapsed={sidebarCollapsed} />
        <main className={styles.main}>
          <Outlet />
        </main>
      </div>

      <MobileBottomNav onAddRecord={() => setQuickAddOpen(true)} />

      {quickAddOpen && (
        <div
          className={styles.overlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-add-title"
          onClick={() => setQuickAddOpen(false)}
        >
          <div className={styles.dialog} onClick={(event) => event.stopPropagation()}>
            <div className={styles.dialogHeader}>
              <h2 id="quick-add-title" className={styles.dialogTitle}>
                Quick Attendance Logging
              </h2>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setQuickAddOpen(false)}
                aria-label="Close dialog"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <p className={styles.dialogBody}>
              Quick attendance logging arrives in Phase 2 alongside local time-log storage and
              session calculation.
            </p>
            <div className={styles.dialogFooter}>
              <Button variant="primary" size="sm" onClick={() => setQuickAddOpen(false)}>
                Got It
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
