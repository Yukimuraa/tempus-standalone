import { Clock, FileText, LayoutDashboard, Plus, Settings } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import styles from './MobileBottomNav.module.css';

interface MobileBottomNavProps {
  onAddRecord: () => void;
}

export function MobileBottomNav({ onAddRecord }: MobileBottomNavProps) {
  return (
    <nav className={styles.nav} aria-label="Mobile navigation">
      <NavLink
        to="/app/dashboard"
        aria-label="Dashboard"
        title="Dashboard"
        className={({ isActive }) => `${styles.item} ${isActive ? styles.itemActive : ''}`}
      >
        <LayoutDashboard size={22} aria-hidden="true" />
      </NavLink>

      <NavLink
        to="/app/time-logs"
        aria-label="Time Logs"
        title="Time Logs"
        className={({ isActive }) => `${styles.item} ${isActive ? styles.itemActive : ''}`}
      >
        <Clock size={22} aria-hidden="true" />
      </NavLink>

      <div className={styles.addSlot}>
        <button
          type="button"
          className={styles.addButton}
          onClick={onAddRecord}
          aria-label="Add attendance record"
          title="Add attendance record"
        >
          <Plus size={24} aria-hidden="true" />
        </button>
      </div>

      <NavLink
        to="/app/reports"
        aria-label="Reports & DTTR"
        title="Reports & DTTR"
        className={({ isActive }) => `${styles.item} ${isActive ? styles.itemActive : ''}`}
      >
        <FileText size={22} aria-hidden="true" />
      </NavLink>

      <NavLink
        to="/app/settings"
        aria-label="Settings"
        title="Settings"
        className={({ isActive }) => `${styles.item} ${isActive ? styles.itemActive : ''}`}
      >
        <Settings size={22} aria-hidden="true" />
      </NavLink>
    </nav>
  );
}
