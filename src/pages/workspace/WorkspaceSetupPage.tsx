import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FolderPlus,
  HardDrive,
  Info,
  Upload,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../../components/common/BrandLogo';
import { Button } from '../../components/common/Button';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { useWorkspace } from '../../hooks/useWorkspace';
import styles from './WorkspaceSetupPage.module.css';

type SetupActionNotice = 'create' | 'restore' | null;

export function WorkspaceSetupPage() {
  const { workspace } = useWorkspace();
  const [notice, setNotice] = useState<SetupActionNotice>(null);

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
              Your workspace lives strictly inside local browser storage (IndexedDB). Choose how
              you want to get started once workspace onboarding and backup tools are enabled.
            </p>
          </div>

          {workspace && (
            <div className={styles.existingBanner} role="status">
              <div className={styles.existingInfo}>
                <CheckCircle2 size={20} aria-hidden="true" />
                <div>
                  <p className={styles.existingTitle}>
                    Existing workspace detected: {workspace.name}
                  </p>
                  <p className={styles.existingText}>
                    Tempus will never overwrite or delete an existing workspace automatically.
                  </p>
                </div>
              </div>
              <Button to="/app/dashboard" variant="accent" size="sm">
                <span>Return to Workspace</span>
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
                Start fresh with a new local OJT workspace configured for your school, host
                company, shift schedule, and required training hours.
              </p>
              <Button variant="primary" size="md" fullWidth onClick={() => setNotice('create')}>
                <span>Create New Workspace</span>
                <ArrowRight size={16} aria-hidden="true" />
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
                Import a previously exported Tempus backup file to restore your attendance logs,
                journal entries, and placement settings on this device.
              </p>
              <Button variant="secondary" size="md" fullWidth onClick={() => setNotice('restore')}>
                <span>Restore From Backup</span>
              </Button>
            </section>
          </div>

          {notice && (
            <div className={styles.noticeCard} role="status" aria-live="polite">
              <div className={styles.noticeLeft}>
                <div className={styles.noticeIcon}>
                  <Info size={18} aria-hidden="true" />
                </div>
                <div>
                  <h3 className={styles.noticeTitle}>
                    {notice === 'create'
                      ? 'Workspace Creation Arrives in Phase 2'
                      : 'Backup Restore Arrives in a Later Phase'}
                  </h3>
                  <p className={styles.noticeText}>
                    {notice === 'create'
                      ? 'No workspace has been created yet. Phase 1 establishes the Dexie.js database foundation and routing shell; interactive onboarding and workspace key generation will be added in Phase 2.'
                      : 'No backup file has been read or written. Schema validation, backup integrity checks, and safe import workflows will be implemented in a later phase.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className={styles.dismissBtn}
                onClick={() => setNotice(null)}
                aria-label="Dismiss notice"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}

          <p className={styles.footnote}>
            <HardDrive size={15} aria-hidden="true" />
            <span>
              Phase 1 foundation mode · Local IndexedDB initialized safely without modifying any
              records.
            </span>
          </p>
        </div>
      </main>
    </div>
  );
}
