import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  HardDrive,
  Home,
  PanelLeft,
  PanelLeftClose,
  Settings,
  User,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { WorkspaceRecord } from '../../types/workspace';
import { BrandLogo } from '../common/BrandLogo';
import { ThemeToggle } from '../common/ThemeToggle';
import styles from './TopNavigation.module.css';

interface TopNavigationProps {
  workspace: WorkspaceRecord;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TW';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function TopNavigation({
  workspace,
  sidebarCollapsed,
  onToggleSidebar,
}: TopNavigationProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const initials = getInitials(workspace.traineeName || workspace.name);

  return (
    <header className={styles.header}>
      <div className={styles.left}>
        <button
          type="button"
          className={`${styles.iconBtn} desktop-only`}
          onClick={onToggleSidebar}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!sidebarCollapsed}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {sidebarCollapsed ? (
            <PanelLeft size={18} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={18} aria-hidden="true" />
          )}
        </button>

        <Link to="/app/dashboard" className={styles.brand}>
          <BrandLogo size={30} alt="Tempus Logo" />
          <span>Tempus</span>
        </Link>
      </div>

      <div className={styles.right} ref={menuRef}>
        <ThemeToggle variant="compact" />

        <button
          type="button"
          className={styles.workspaceTrigger}
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="Workspace menu"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
        >
          <span className={styles.avatar} aria-hidden="true">
            {initials}
          </span>
          <span className={styles.workspaceLabel}>{workspace.name}</span>
          <ChevronDown size={15} className={styles.chevron} aria-hidden="true" />
        </button>

        {menuOpen && (
          <div className={styles.menu} role="menu">
            <div className={styles.menuHeader}>
              <p className={styles.menuWorkspaceName}>{workspace.name}</p>
              <span className={styles.menuStorageTag}>
                <HardDrive size={12} aria-hidden="true" />
                <span>Stored Locally (IndexedDB)</span>
              </span>
            </div>

            <div className="mobile-only">
              <p className={styles.menuSectionLabel}>More Views</p>
              <Link
                to="/app/calendar"
                className={styles.menuItem}
                role="menuitem"
                onClick={() => setMenuOpen(false)}
              >
                <CalendarDays size={16} aria-hidden="true" />
                <span>Calendar</span>
              </Link>
              <Link
                to="/app/journal"
                className={styles.menuItem}
                role="menuitem"
                onClick={() => setMenuOpen(false)}
              >
                <BookOpen size={16} aria-hidden="true" />
                <span>Daily Journal</span>
              </Link>
              <div className={styles.menuDivider} />
            </div>

            <Link
              to="/app/profile"
              className={styles.menuItem}
              role="menuitem"
              onClick={() => setMenuOpen(false)}
            >
              <User size={16} aria-hidden="true" />
              <span>Profile</span>
            </Link>
            <Link
              to="/app/settings"
              className={styles.menuItem}
              role="menuitem"
              onClick={() => setMenuOpen(false)}
            >
              <Settings size={16} aria-hidden="true" />
              <span>Settings</span>
            </Link>
            <div className={styles.menuDivider} />
            <Link
              to="/landing"
              className={styles.menuItem}
              role="menuitem"
              onClick={() => setMenuOpen(false)}
            >
              <Home size={16} aria-hidden="true" />
              <span>View Landing Page</span>
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
