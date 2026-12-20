import {
  BookOpen,
  CalendarDays,
  Clock,
  FileText,
  LayoutDashboard,
  Settings,
  User,
  type LucideIcon,
} from 'lucide-react';

export interface NavItemConfig {
  key: string;
  label: string;
  path: string;
  Icon: LucideIcon;
  section: 'primary' | 'secondary';
}

export const APP_NAV_ITEMS: NavItemConfig[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    path: '/app/dashboard',
    Icon: LayoutDashboard,
    section: 'primary',
  },
  {
    key: 'time-logs',
    label: 'Time Logs',
    path: '/app/time-logs',
    Icon: Clock,
    section: 'primary',
  },
  {
    key: 'reports',
    label: 'Reports & DTTR',
    path: '/app/reports',
    Icon: FileText,
    section: 'primary',
  },
  {
    key: 'calendar',
    label: 'Calendar',
    path: '/app/calendar',
    Icon: CalendarDays,
    section: 'primary',
  },
  {
    key: 'journal',
    label: 'Daily Journal',
    path: '/app/journal',
    Icon: BookOpen,
    section: 'primary',
  },
  {
    key: 'profile',
    label: 'Profile',
    path: '/app/profile',
    Icon: User,
    section: 'secondary',
  },
  {
    key: 'settings',
    label: 'Settings',
    path: '/app/settings',
    Icon: Settings,
    section: 'secondary',
  },
];

export const PRIMARY_NAV_ITEMS = APP_NAV_ITEMS.filter((item) => item.section === 'primary');
export const SECONDARY_NAV_ITEMS = APP_NAV_ITEMS.filter((item) => item.section === 'secondary');
