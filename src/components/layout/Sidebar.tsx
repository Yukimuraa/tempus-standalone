import { NavLink } from 'react-router-dom';
import { useWorkspace } from '../../hooks/useWorkspace';
import { UserAvatar } from '../common/UserAvatar';
import { PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from './navItems';
import styles from './Sidebar.module.css';

interface SidebarProps {
  collapsed: boolean;
}

export function Sidebar({ collapsed }: SidebarProps) {
  const { workspace, ojtProfile } = useWorkspace();
  const displayName = ojtProfile?.academic.studentFullName?.trim() || workspace?.name || 'Profile';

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

        {workspace && (
          <NavLink
            to="/app/profile"
            title={collapsed ? displayName : undefined}
            aria-label={`${displayName} profile`}
            className={styles.profileRow}
          >
            <UserAvatar
              src={workspace.avatarDataUrl}
              name={ojtProfile?.academic.studentFullName}
              fallbackName={workspace.name}
              size={28}
            />
            {!collapsed && <span className={styles.profileName}>{displayName}</span>}
          </NavLink>
        )}
      </nav>
    </aside>
  );
}
