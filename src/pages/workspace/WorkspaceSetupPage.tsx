import { lazy, Suspense, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FolderPlus,
  HardDrive,
  Upload,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandLogo } from '../../components/common/BrandLogo';
import { Button } from '../../components/common/Button';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { CreateWorkspaceModal } from '../../components/workspace/CreateWorkspaceModal';
import { useWorkspace } from '../../hooks/useWorkspace';
import styles from './WorkspaceSetupPage.module.css';

// Lazy-load RestoreBackupModal (and its transitive pdf-lib/backupService graph)
// only when the user opens the restore flow.
const RestoreBackupModal = lazy(() =>
  import('../../components/workspace/RestoreBackupModal').then((m) => ({
    default: m.RestoreBackupModal,
  })),
);

export function WorkspaceSetupPage() {
  const { workspace, onboardingStatus } = useWorkspace();
  const navigate = useNavigate();
  const [createOpen, setCreateOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);

  const activeDestination =
    onboardingStatus === 'completed' ? '/app/dashboard' : '/onboarding';
  const activeActionLabel =
    onboardingStatus === 'completed' ? 'Return to Workspace' : 'Continue Onboarding';

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className="tempus-container">
          <div className={styles.headerInner}>
            <Link to="/landing" className={styles.brand}>
              <BrandLogo size={32} alt="Tempus Logo" />
              <span>Tempus</span>
            </Link>
            <ThemeToggle variant="compact" />
          </div>
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.container}>
          <Link to="/landing" className={styles.backLink}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to Landing Page</span>
          </Link>

          <div className={styles.intro}>
            <span className="tempus-section-eyebrow">Workspace Entry</span>
            <h1 className={styles.title}>Set Up Your Tempus Workspace</h1>
            <p className={styles.subtitle}>
              Your workspace is stored locally inside this browser using IndexedDB. Create a new
              local workspace or restore a previously exported Tempus JSON backup file.
            </p>
          </div>

          {workspace && (
            <div className={styles.existingBanner} role="status">
              <div className={styles.existingInfo}>
                <CheckCircle2 size={20} aria-hidden="true" />
                <div>
                  <p className={styles.existingTitle}>
                    Active workspace detected: {workspace.name}
                  </p>
                  <p className={styles.existingText}>
                    Tempus prevents creating duplicate active workspaces and will never overwrite
                    your existing workspace without confirmation.
                  </p>
                </div>
              </div>
              <Button to={activeDestination} variant="accent" size="sm">
                <span>{activeActionLabel}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Button>
            </div>
          )}

          <div className={styles.grid}>
            <section className={styles.optionCard} aria-labelledby="create-workspace-title">
              <div className={styles.optionIcon}>
                <FolderPlus size={24} aria-hidden="true" />
              </div>
              <h2 id="create-workspace-title" className={styles.optionTitle}>
                Create New Workspace
              </h2>
              <p className={styles.optionDesc}>
                Start fresh with a new local workspace on this browser and device. Generates a
                unique ID and a human-readable Tempus workspace identifier.
              </p>
              <Button
                variant="primary"
                size="md"
                fullWidth
                disabled={Boolean(workspace)}
                onClick={() => setCreateOpen(true)}
              >
                <span>{workspace ? 'Workspace Already Active' : 'Create New Workspace'}</span>
                {!workspace && <ArrowRight size={16} aria-hidden="true" />}
              </Button>
            </section>

            <section className={styles.optionCard} aria-labelledby="restore-backup-title">
              <div className={`${styles.optionIcon} ${styles.optionIconMuted}`}>
                <Upload size={24} aria-hidden="true" />
              </div>
              <h2 id="restore-backup-title" className={styles.optionTitle}>
                Restore From Backup
              </h2>
              <p className={styles.optionDesc}>
                Import a previously exported Tempus JSON backup file. Validates structure, shows a
                summary, and asks for confirmation before changing anything.
              </p>
              <Button
                variant="secondary"
                size="md"
                fullWidth
                onClick={() => setRestoreOpen(true)}
              >
                <span>Restore From Backup</span>
              </Button>
            </section>
          </div>

          <p className={styles.footnote}>
            <HardDrive size={15} aria-hidden="true" />
            <span>
              Local-first storage · Data stays on this browser and device without cloud sync.{' '}
              <Link
                to="/help#device-transfer"
                style={{ color: 'var(--accent-text)', fontWeight: 700, textDecoration: 'none' }}
              >
                Data &amp; Device Transfer Guide
              </Link>
            </span>
          </p>
        </div>
      </main>

      <CreateWorkspaceModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setCreateOpen(false);
          navigate('/onboarding', { replace: true });
        }}
      />

      {restoreOpen && (
        <Suspense fallback={null}>
          <RestoreBackupModal
            isOpen={restoreOpen}
            onClose={() => setRestoreOpen(false)}
            onRestored={(_name, onboardingCompleted) => {
              setRestoreOpen(false);
              navigate(onboardingCompleted ? '/app/dashboard' : '/onboarding', {
                replace: true,
              });
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
