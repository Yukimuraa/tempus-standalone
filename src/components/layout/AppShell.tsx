import { useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import type { WorkspaceRecord } from '../../types/workspace';
import { MobileBottomNav } from './MobileBottomNav';
import { Sidebar } from './Sidebar';
import { TopNavigation } from './TopNavigation';
import styles from './AppShell.module.css';

interface AppShellProps {
  workspace: WorkspaceRecord;
}

export function AppShell({ workspace }: AppShellProps) {
  const navigate = useNavigate();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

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

      <MobileBottomNav onAddRecord={() => navigate('/app/time-logs?log=1')} />
    </div>
  );
}
