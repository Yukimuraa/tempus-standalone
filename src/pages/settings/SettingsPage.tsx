import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  HardDrive,
  Pencil,
  Upload,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { IosSwitch } from '../../components/attendance/IosSwitch';
import { Button } from '../../components/common/Button';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { PageLayout } from '../../components/layout/PageLayout';
import { RemindersSettingsSection } from '../../components/settings/RemindersSettingsSection';
import { RestoreBackupModal } from '../../components/workspace/RestoreBackupModal';
import { useWorkspace } from '../../hooks/useWorkspace';
import { downloadBackupFile, exportWorkspaceBackup } from '../../services/backupService';
import {
  isTimePickerSoundEnabled,
  playTimePickerTick,
  setTimePickerSoundEnabledCache,
} from '../../services/timePickerSound';
import {
  MAX_WORKSPACE_NAME_LENGTH,
  renameWorkspace,
  updateWorkspaceTimePickerSound,
} from '../../services/workspaceService';
import styles from './SettingsPage.module.css';

interface StatusFeedback {
  type: 'success' | 'error';
  message: string;
}

function formatCreatedDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SettingsPage() {
  const { workspace, preferences, ojtProfile, onboardingStatus, setActiveWorkspaceState } =
    useWorkspace();

  const [isRenaming, setIsRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);
  const [workspaceStatus, setWorkspaceStatus] = useState<StatusFeedback | null>(null);

  const [copiedKey, setCopiedKey] = useState(false);

  const [isExporting, setIsExporting] = useState(false);
  const [backupStatus, setBackupStatus] = useState<StatusFeedback | null>(null);
  const [restoreOpen, setRestoreOpen] = useState(false);

  const soundEnabled = preferences?.timePickerSoundEnabled ?? isTimePickerSoundEnabled();

  const handleToggleTimePickerSound = async (nextEnabled: boolean) => {
    setTimePickerSoundEnabledCache(nextEnabled);
    if (nextEnabled) {
      playTimePickerTick(true);
    }
    try {
      if (workspace) {
        const updatedPrefs = await updateWorkspaceTimePickerSound(workspace.id, nextEnabled);
        setActiveWorkspaceState(workspace, updatedPrefs);
      }
    } catch {
      // Keep cached preference usable even if DB write fails transiently
    }
  };

  if (!workspace) {
    return null;
  }

  const startRename = () => {
    setDraftName(workspace.name);
    setWorkspaceStatus(null);
    setIsRenaming(true);
  };

  const handleRenameSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setWorkspaceStatus(null);
    setIsSavingName(true);

    try {
      const updated = await renameWorkspace(workspace.id, draftName);
      setActiveWorkspaceState(updated, preferences);
      setIsRenaming(false);
      setWorkspaceStatus({
        type: 'success',
        message: `Workspace renamed to "${updated.name}". Your unique ID and key were unchanged.`,
      });
    } catch (err) {
      setWorkspaceStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to rename workspace.',
      });
    } finally {
      setIsSavingName(false);
    }
  };

  const handleCopyKey = async () => {
    setWorkspaceStatus(null);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(workspace.workspaceKey);
        setCopiedKey(true);
        window.setTimeout(() => setCopiedKey(false), 2000);
      } else {
        setWorkspaceStatus({
          type: 'error',
          message: 'Clipboard access is unavailable. Please select and copy the workspace key manually.',
        });
      }
    } catch {
      setWorkspaceStatus({
        type: 'error',
        message: 'Could not copy workspace key automatically. Please copy it manually.',
      });
    }
  };

  const handleExportBackup = async () => {
    setBackupStatus(null);
    setIsExporting(true);
    try {
      const result = await exportWorkspaceBackup(workspace.id);
      downloadBackupFile(result.json, result.filename);
      setBackupStatus({
        type: 'success',
        message: `Backup exported as ${result.filename}. Store this file safely — it is plain JSON and is not synced to any server.`,
      });
    } catch (err) {
      setBackupStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to export workspace backup.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <PageLayout
      title="Settings"
      description="Manage your local workspace details, appearance, and manual backups."
    >
      <div className={styles.stack}>
        {/* Workspace Information Section */}
        <section className={styles.card} aria-labelledby="workspace-info-heading">
          <div className={styles.cardHeader}>
            <div className={styles.cardTitleGroup}>
              <h2 id="workspace-info-heading" className={styles.cardTitle}>
                Workspace Information
              </h2>
              <p className={styles.cardDesc}>
                Details for the workspace stored locally in this browser.
              </p>
            </div>
            <span className={styles.storageBadge}>
              <HardDrive size={14} aria-hidden="true" />
              <span>Local device</span>
            </span>
          </div>

          <div className={styles.infoGrid}>
            <div className={`${styles.infoTile} ${styles.infoTileWide}`}>
              <span className={styles.tileLabel}>Workspace Name</span>
              {isRenaming ? (
                <form className={styles.renameForm} onSubmit={(e) => void handleRenameSubmit(e)}>
                  <input
                    type="text"
                    className={styles.renameInput}
                    value={draftName}
                    maxLength={MAX_WORKSPACE_NAME_LENGTH}
                    onChange={(event) => setDraftName(event.target.value)}
                    aria-label="New workspace name"
                    autoFocus
                  />
                  <div className={styles.renameActions}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSavingName}
                      onClick={() => {
                        setIsRenaming(false);
                        setWorkspaceStatus(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" size="sm" disabled={isSavingName}>
                      {isSavingName ? 'Saving…' : 'Save Name'}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className={styles.tileValueRow}>
                  <span className={styles.tileValue}>{workspace.name}</span>
                  <Button variant="secondary" size="sm" onClick={startRename}>
                    <Pencil size={14} aria-hidden="true" />
                    <span>Rename</span>
                  </Button>
                </div>
              )}
            </div>

            <div className={styles.infoTile}>
              <span className={styles.tileLabel}>Workspace Key</span>
              <div className={styles.tileValueRow}>
                <span className={styles.monoKey}>{workspace.workspaceKey}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleCopyKey()}
                  aria-label="Copy workspace key"
                >
                  {copiedKey ? (
                    <>
                      <Check size={14} aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={14} aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </Button>
              </div>
              <span className={styles.tileHint}>
                Local identifier only — not a password or cloud recovery credential.
              </span>
            </div>

            <div className={styles.infoTile}>
              <span className={styles.tileLabel}>Created On</span>
              <span className={styles.tileValue}>{formatCreatedDate(workspace.createdAt)}</span>
              <span className={styles.tileHint}>
                Storage type: Local device (IndexedDB) · Schema v{workspace.schemaVersion}
              </span>
            </div>
          </div>

          {workspaceStatus && (
            <div
              className={`${styles.statusBanner} ${
                workspaceStatus.type === 'success' ? styles.statusSuccess : styles.statusError
              }`}
              role={workspaceStatus.type === 'error' ? 'alert' : 'status'}
            >
              {workspaceStatus.type === 'success' ? (
                <CheckCircle2 size={17} aria-hidden="true" />
              ) : (
                <AlertTriangle size={17} aria-hidden="true" />
              )}
              <span>{workspaceStatus.message}</span>
            </div>
          )}

          <p className={styles.note}>
            Data is stored strictly inside this browser and is not synchronized or shared between
            devices.
          </p>
        </section>

        {/* OJT Onboarding & Profile Link */}
        <section className={styles.card} aria-labelledby="ojt-profile-settings-heading">
          <div className={styles.inlineRow}>
            <div className={styles.cardTitleGroup}>
              <h2 id="ojt-profile-settings-heading" className={styles.cardTitle}>
                OJT Requirements &amp; Profile
              </h2>
              <p className={styles.cardDesc}>
                {ojtProfile
                  ? `Target: ${ojtProfile.requirements.requiredHours} hrs · ${ojtProfile.company.companyName} (${ojtProfile.academic.schoolName})`
                  : onboardingStatus === 'completed'
                    ? 'OJT onboarding completed.'
                    : 'Complete onboarding to configure target hours, schedule, and placement details.'}
              </p>
            </div>
            <Button to="/app/profile" variant="secondary" size="sm">
              <Pencil size={14} aria-hidden="true" />
              <span>Edit OJT Details</span>
            </Button>
          </div>
        </section>

        {/* Appearance & Theme Section */}
        <section className={styles.card} aria-labelledby="theme-settings-heading">
          <div className={styles.cardTitleGroup}>
            <h2 id="theme-settings-heading" className={styles.cardTitle}>
              Appearance &amp; Theme
            </h2>
            <p className={styles.cardDesc}>
              Choose Light, Dark, or follow your device’s System appearance preference. Saved in
              your workspace preferences.
            </p>
          </div>
          <div className={styles.themeControlRow}>
            <ThemeToggle variant="segmented" />
          </div>
        </section>

        {/* Time Picker Sound Section */}
        <section className={styles.card} aria-labelledby="sound-settings-heading">
          <div className={styles.switchRow}>
            <div className={styles.cardTitleGroup}>
              <h2 id="sound-settings-heading" className={styles.cardTitle}>
                Time Picker Sound
              </h2>
              <p className={styles.cardDesc}>
                Play a subtle sound when scrolling through time.
              </p>
            </div>
            <IosSwitch
              checked={soundEnabled}
              onChange={(next) => void handleToggleTimePickerSound(next)}
              ariaLabel="Time Picker Sound"
            />
          </div>
        </section>

        {/* Reminders & Notifications Section */}
        <RemindersSettingsSection />

        {/* Backup & Restore Section */}
        <section className={styles.card} aria-labelledby="backup-settings-heading">
          <div className={styles.cardTitleGroup}>
            <h2 id="backup-settings-heading" className={styles.cardTitle}>
              Backup &amp; Restore
            </h2>
            <p className={styles.cardDesc}>
              Export your workspace and preferences as a downloadable JSON file, or restore from a
              previous Tempus backup.
            </p>
          </div>

          <div className={styles.actionRow}>
            <Button
              variant="primary"
              size="md"
              onClick={() => void handleExportBackup()}
              disabled={isExporting}
            >
              <Download size={16} aria-hidden="true" />
              <span>{isExporting ? 'Exporting…' : 'Export Backup'}</span>
            </Button>
            <Button variant="secondary" size="md" onClick={() => setRestoreOpen(true)}>
              <Upload size={16} aria-hidden="true" />
              <span>Restore From Backup</span>
            </Button>
          </div>

          {backupStatus && (
            <div
              className={`${styles.statusBanner} ${
                backupStatus.type === 'success' ? styles.statusSuccess : styles.statusError
              }`}
              role={backupStatus.type === 'error' ? 'alert' : 'status'}
            >
              {backupStatus.type === 'success' ? (
                <CheckCircle2 size={17} aria-hidden="true" />
              ) : (
                <AlertTriangle size={17} aria-hidden="true" />
              )}
              <span>{backupStatus.message}</span>
            </div>
          )}

          <p className={styles.note}>
            Backup files are plain, unencrypted JSON documents intended for manual safekeeping.
            Future phases will extend this format without breaking backups created in Phase 2.{' '}
            <Link
              to="/help#device-transfer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                color: 'var(--accent-text)',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              <ArrowLeftRight size={13} aria-hidden="true" />
              <span>View Data &amp; Device Transfer Guide</span>
            </Link>
          </p>
        </section>
      </div>

      <RestoreBackupModal
        isOpen={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        onRestored={(restoredName) => {
          setRestoreOpen(false);
          setBackupStatus({
            type: 'success',
            message: `Workspace "${restoredName}" restored successfully.`,
          });
        }}
      />
    </PageLayout>
  );
}
