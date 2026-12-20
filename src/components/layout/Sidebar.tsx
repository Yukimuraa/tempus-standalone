import { NavLink } from 'react-router-dom';
import { PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from './navItems';
import styles from './Sidebar.module.css';

interface SidebarProps {
  collapsed: boolean;
}

export function Sidebar({ collapsed }: SidebarProps) {
  return (
    <aside
      className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''}`}
      aria-label="Workspace navigation"
    >
      <nav className={styles.section} aria-label="Main workspace sections">
        {!collapsed && <span className={styles.sectionLabel}>Workspace</span>}
        {PRIMARY_NAV_ITEMS.map(({ key, label, path, Icon }) => (
          <NavLink
            key={key}
            to={path}
            title={collapsed ? label : undefined}
            aria-label={label}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <Icon size={20} className={styles.icon} aria-hidden="true" />
            {!collapsed && <span>{label}</span>}
          </NavLink>
        ))}
      </nav>

      <nav className={`${styles.section} ${styles.footer}`} aria-label="Account and preferences">
        {!collapsed && <span className={styles.sectionLabel}>Preferences</span>}
        {SECONDARY_NAV_ITEMS.map(({ key, label, path, Icon }) => (
          <NavLink
            key={key}
            to={path}
            title={collapsed ? label : undefined}
            aria-label={label}
            className={({ isActive }) =>
              `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
            }
          >
            <Icon size={20} className={styles.icon} aria-hidden="true" />
            {!collapsed && <span>{label}</span>}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
