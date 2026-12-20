import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from './Button';
import styles from './StateScreens.module.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('[Tempus] Unhandled application error:', error);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className={styles.screen} role="alert">
          <div className={styles.card}>
            <div className={styles.iconBadge}>
              <AlertTriangle size={24} aria-hidden="true" />
            </div>
            <h1 className={styles.title}>Something Went Wrong</h1>
            <p className={styles.message}>
              Tempus encountered an unexpected error. Your local browser storage was not cleared.
            </p>
            <div className={styles.detail}>{this.state.message}</div>
            <Button variant="primary" size="md" onClick={this.handleReload}>
              <RotateCw size={16} aria-hidden="true" />
              <span>Reload Application</span>
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
