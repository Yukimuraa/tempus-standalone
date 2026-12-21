import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLoadingScreen, DatabaseErrorScreen } from '../components/common/StateScreens';
import { AppShell } from '../components/layout/AppShell';
import { useWorkspace } from '../hooks/useWorkspace';
import { AttendancePage } from '../pages/attendance/AttendancePage';
import { DashboardPage } from '../pages/dashboard/DashboardPage';
import {
  HelpSupportPage,
  PrivacyPolicyPage,
  TermsOfServicePage,
} from '../pages/landing/InfoPages';
import { AboutTempusPage, FeedbackPage, SupportPage } from '../pages/landing/PublicPages';
import { LandingPage } from '../pages/landing/LandingPage';
import { OnboardingPage } from '../pages/onboarding/OnboardingPage';
import { CalendarPage } from '../pages/calendar/CalendarPage';
import { ReportsPage } from '../pages/reports/ReportsPage';
import { JournalPage } from '../pages/journal/JournalPage';
import { ProfilePage } from '../pages/profile/ProfilePage';
import { SettingsPage } from '../pages/settings/SettingsPage';
import { WorkspaceSetupPage } from '../pages/workspace/WorkspaceSetupPage';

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
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
