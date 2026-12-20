import { AppRouter } from './app/AppRouter';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { PwaUpdatePrompt } from './components/common/PwaUpdatePrompt';
import { ThemeProvider } from './hooks/useTheme';
import { WorkspaceProvider } from './hooks/useWorkspace';

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <WorkspaceProvider>
          <AppRouter />
          <PwaUpdatePrompt />
        </WorkspaceProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
