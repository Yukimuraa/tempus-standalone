import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLoadingScreen, DatabaseErrorScreen } from '../components/common/StateScreens';
import { AppShell } from '../components/layout/AppShell';
import { useWorkspace } from '../hooks/useWorkspace';
import { LandingPage } from '../pages/landing/LandingPage';

// Route-level code splitting so the landing page and app shell load quickly.
// Heavy modules (DTTR/PDF, Supabase client, Calendar, Journal, Reports) load on demand.
const WorkspaceSetupPage = lazy(() =>
  import('../pages/workspace/WorkspaceSetupPage').then((m) => ({
    default: m.WorkspaceSetupPage,
  })),
);
const OnboardingPage = lazy(() =>
  import('../pages/onboarding/OnboardingPage').then((m) => ({
    default: m.OnboardingPage,
  })),
);
const DashboardPage = lazy(() =>
  import('../pages/dashboard/DashboardPage').then((m) => ({
    default: m.DashboardPage,
  })),
);
const AttendancePage = lazy(() =>
  import('../pages/attendance/AttendancePage').then((m) => ({
    default: m.AttendancePage,
  })),
);
const ReportsPage = lazy(() =>
  import('../pages/reports/ReportsPage').then((m) => ({
    default: m.ReportsPage,
  })),
);
const CalendarPage = lazy(() =>
  import('../pages/calendar/CalendarPage').then((m) => ({
    default: m.CalendarPage,
  })),
);
const JournalPage = lazy(() =>
  import('../pages/journal/JournalPage').then((m) => ({
    default: m.JournalPage,
  })),
);
const ProfilePage = lazy(() =>
  import('../pages/profile/ProfilePage').then((m) => ({
    default: m.ProfilePage,
  })),
);
const SettingsPage = lazy(() =>
  import('../pages/settings/SettingsPage').then((m) => ({
    default: m.SettingsPage,
  })),
);
const FeedbackPage = lazy(() =>
  import('../pages/landing/PublicPages').then((m) => ({
    default: m.FeedbackPage,
  })),
);
const AboutTempusPage = lazy(() =>
  import('../pages/landing/PublicPages').then((m) => ({
    default: m.AboutTempusPage,
  })),
);
const SupportPage = lazy(() =>
  import('../pages/landing/PublicPages').then((m) => ({
    default: m.SupportPage,
  })),
);
const HelpSupportPage = lazy(() =>
  import('../pages/landing/InfoPages').then((m) => ({
    default: m.HelpSupportPage,
  })),
);
const PrivacyPolicyPage = lazy(() =>
  import('../pages/landing/InfoPages').then((m) => ({
    default: m.PrivacyPolicyPage,
  })),
);
const TermsOfServicePage = lazy(() =>
  import('../pages/landing/InfoPages').then((m) => ({
    default: m.TermsOfServicePage,
  })),
);

function RootEntryRoute() {
  const { workspace, onboardingStatus } = useWorkspace();
  if (!workspace) {
    return <LandingPage />;
  }
  if (onboardingStatus !== 'completed') {
    return <Navigate to="/onboarding" replace />;
  }
  return <Navigate to="/app/dashboard" replace />;
}

function OnboardingRoute() {
  const { workspace, onboardingStatus } = useWorkspace();
  if (!workspace) {
    return <Navigate to="/setup" replace />;
  }
  if (onboardingStatus === 'completed') {
    return <Navigate to="/app/dashboard" replace />;
  }
  return <OnboardingPage />;
}

function ProtectedAppShell() {
  const { workspace, onboardingStatus } = useWorkspace();
  if (!workspace) {
    return <Navigate to="/setup" replace />;
  }
  if (onboardingStatus !== 'completed') {
    return <Navigate to="/onboarding" replace />;
  }
  return <AppShell workspace={workspace} />;
}

export function AppRoutes() {
  const { status, error, refreshWorkspace } = useWorkspace();

  if (status === 'loading') {
    return <AppLoadingScreen />;
  }

  if (status === 'error') {
    return (
      <DatabaseErrorScreen
        message={error ?? 'Failed to initialize local browser storage.'}
        onRetry={() => void refreshWorkspace()}
      />
    );
  }

  return (
    <Suspense fallback={<AppLoadingScreen />}>
      <Routes>
        <Route path="/" element={<RootEntryRoute />} />
        <Route path="/landing" element={<LandingPage />} />
        <Route path="/setup" element={<WorkspaceSetupPage />} />
        <Route path="/onboarding" element={<OnboardingRoute />} />
        <Route path="/feedback" element={<FeedbackPage />} />
        <Route path="/about" element={<AboutTempusPage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/terms" element={<TermsOfServicePage />} />
        <Route path="/help" element={<HelpSupportPage />} />

        <Route path="/app" element={<ProtectedAppShell />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="time-logs" element={<AttendancePage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="journal" element={<JournalPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
