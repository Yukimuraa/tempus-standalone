import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  FolderPlus,
  HardDrive,
  RefreshCw,
  X,
} from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useWorkspace } from '../../hooks/useWorkspace';
import { generateWorkspaceKey } from '../../services/workspaceKey';
import {
  createWorkspace,
  DEFAULT_WORKSPACE_NAME,
  MAX_WORKSPACE_NAME_LENGTH,
  validateWorkspaceName,
} from '../../services/workspaceService';
import { Button } from '../common/Button';
import styles from './WorkspaceModals.module.css';

interface CreateWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export function CreateWorkspaceModal({
  isOpen,
  onClose,
  onCreated,
}: CreateWorkspaceModalProps) {
  const { preference } = useTheme();
  const { setActiveWorkspaceState } = useWorkspace();

  const [step, setStep] = useState<'configure' | 'confirm'>('configure');
  const [name, setName] = useState(DEFAULT_WORKSPACE_NAME);
  const [workspaceKey, setWorkspaceKey] = useState(() => generateWorkspaceKey());
  const [confirmedLocal, setConfirmedLocal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStep('configure');
    setName(DEFAULT_WORKSPACE_NAME);
    setWorkspaceKey(generateWorkspaceKey());
    setConfirmedLocal(false);
    setIsSubmitting(false);
    setError(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleRegenerateKey = () => {
    setWorkspaceKey(generateWorkspaceKey());
    setError(null);
  };

  const handleNext = () => {
    setError(null);
    try {
      const validated = validateWorkspaceName(name);
      setName(validated);
      setStep('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please enter a valid workspace name.');
    }
  };

  const handleConfirmCreate = async () => {
    if (!confirmedLocal) {
      setError('Please confirm that you understand your workspace is stored locally.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      const { workspace, preferences } = await createWorkspace({
        name,
        workspaceKey,
        themePreference: preference,
      });
      setActiveWorkspaceState(workspace, preferences);
      onCreated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to create workspace in local storage. Please try again.',
      );
      setIsSubmitting(false);
    }
  };

  const themeLabel =
    preference === 'dark' ? 'Dark' : preference === 'light' ? 'Light' : 'System';

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-workspace-modal-title"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div className={styles.dialog} onClick={(event) => event.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.headerIcon}>
              <FolderPlus size={20} aria-hidden="true" />
            </div>
            <div>
              <h2 id="create-workspace-modal-title" className={styles.title}>
                {step === 'configure' ? 'Create New Workspace' : 'Confirm Workspace Creation'}
              </h2>
              <p className={styles.subtitle}>
                {step === 'configure'
                  ? 'Step 1 of 2 · Name and local identifier'
                  : 'Step 2 of 2 · Review summary before saving'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.body}>
          {step === 'configure' ? (
            <>
              <div className={styles.infoBox}>
                <HardDrive size={18} aria-hidden="true" />
                <span>
                  This workspace is stored locally inside this browser on your current device using
                  IndexedDB. No account, password, or cloud server is used.
                </span>
              </div>

              <div className={styles.field}>
                <label htmlFor="workspace-name-input" className={styles.label}>
                  Workspace Name
                </label>
                <input
                  id="workspace-name-input"
                  type="text"
                  className={styles.input}
                  value={name}
                  maxLength={MAX_WORKSPACE_NAME_LENGTH}
                  onChange={(event) => {
                    setName(event.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={DEFAULT_WORKSPACE_NAME}
                  autoFocus
                />
                <span className={styles.hint}>
                  Give your local workspace a recognizable name. You can rename it anytime in
                  Settings.
                </span>
              </div>

              <div className={styles.field}>
                <span className={styles.label}>Local Workspace Key</span>
                <div className={styles.keyRow}>
                  <div className={styles.keyBox} data-testid="generated-workspace-key">
                    {workspaceKey}
                  </div>
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={handleRegenerateKey}
                    aria-label="Regenerate workspace key"
                    title="Generate a new key"
                  >
                    <RefreshCw size={16} aria-hidden="true" />
                  </Button>
                </div>
                <span className={styles.hint}>
                  This human-readable key is a local identifier — not a password or cloud recovery
                  credential. It cannot recover your data on another device.
                </span>
              </div>
            </>
          ) : (
            <>
              <div className={styles.summaryCard}>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Workspace Name</span>
                  <span className={styles.summaryValue}>{name}</span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Workspace Key</span>
                  <span className={`${styles.summaryValue} ${styles.mono}`}>{workspaceKey}</span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Storage Location</span>
                  <span className={styles.summaryValue}>Local device (IndexedDB)</span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Theme Preference</span>
                  <span className={styles.summaryValue}>{themeLabel}</span>
                </div>
              </div>

              <div className={styles.warningBox}>
                <AlertTriangle size={18} aria-hidden="true" />
                <span>
                  Clearing browser data or switching devices will not bring this workspace back
                  automatically. Use Backup Export in Settings to keep manual copies.
                </span>
              </div>

              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={confirmedLocal}
                  onChange={(event) => {
                    setConfirmedLocal(event.target.checked);
                    if (error) setError(null);
                  }}
                />
                <span>
                  I understand this workspace is stored locally on this browser and that the
                  workspace key is only an identifier, not a cloud recovery credential.
                </span>
              </label>
            </>
          )}

          {error && (
            <div className={styles.errorBox} role="alert">
              <AlertTriangle size={18} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className={styles.footer}>
          {step === 'configure' ? (
            <>
              <Button variant="ghost" size="md" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="primary" size="md" onClick={handleNext}>
                <span>Review Summary</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  setStep('configure');
                  setError(null);
                }}
                disabled={isSubmitting}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Back</span>
              </Button>
              <Button
                variant="accent"
                size="md"
                onClick={() => void handleConfirmCreate()}
                disabled={isSubmitting || !confirmedLocal}
              >
                <span>{isSubmitting ? 'Creating…' : 'Create Workspace'}</span>
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
