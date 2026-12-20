import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Upload,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  downloadBackupFile,
  exportWorkspaceBackup,
  parseBackupJson,
  restoreWorkspaceBackup,
} from '../../services/backupService';
import type { TempusBackupPayload } from '../../types/workspace';
import { Button } from '../common/Button';
import styles from './WorkspaceModals.module.css';

interface RestoreBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRestored: (workspaceName: string, onboardingCompleted: boolean) => void;
}

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function RestoreBackupModal({
  isOpen,
  onClose,
  onRestored,
}: RestoreBackupModalProps) {
  const { workspace: existingWorkspace, setActiveWorkspaceState } = useWorkspace();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [payload, setPayload] = useState<TempusBackupPayload | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [isExportingCurrent, setIsExportingCurrent] = useState(false);
  const [exportedCurrentNote, setExportedCurrentNote] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedFileName(null);
    setPayload(null);
    setConfirmReplace(false);
    setIsExportingCurrent(false);
    setExportedCurrentNote(null);
    setIsRestoring(false);
    setError(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isRestoring) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isRestoring, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setPayload(null);
    setConfirmReplace(false);
    setSelectedFileName(file.name);

    try {
      const text = await file.text();
      const validated = parseBackupJson(text);
      setPayload(validated);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to read or validate the selected backup file.',
      );
    }
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    void handleFileSelected(file);
    event.target.value = '';
  };

  const handleExportCurrent = async () => {
    if (!existingWorkspace) return;
    setIsExportingCurrent(true);
    setExportedCurrentNote(null);
    setError(null);
    try {
      const exported = await exportWorkspaceBackup(existingWorkspace.id);
      downloadBackupFile(exported.json, exported.filename);
      setExportedCurrentNote(`Downloaded safety backup: ${exported.filename}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to export current workspace backup.',
      );
    } finally {
      setIsExportingCurrent(false);
    }
  };

  const handleRestore = async () => {
    if (!payload) return;
    if (existingWorkspace && !confirmReplace) {
      setError('Please confirm replacing the active workspace before restoring.');
      return;
    }

    setError(null);
    setIsRestoring(true);

    try {
      const result = await restoreWorkspaceBackup(payload, {
        allowReplaceExisting: Boolean(existingWorkspace && confirmReplace),
      });
      setActiveWorkspaceState(result.workspace, result.preferences, result.onboarding);
      onRestored(result.workspace.name, result.onboarding.state?.status === 'completed');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to restore backup. No existing data was changed.',
      );
      setIsRestoring(false);
    }
  };

  const canSubmit = Boolean(payload) && (!existingWorkspace || confirmReplace) && !isRestoring;

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="restore-backup-modal-title"
      onClick={() => {
        if (!isRestoring) onClose();
      }}
    >
      <div className={styles.dialog} onClick={(event) => event.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={`${styles.headerIcon} ${styles.headerIconMuted}`}>
              <Upload size={20} aria-hidden="true" />
            </div>
            <div>
              <h2 id="restore-backup-modal-title" className={styles.title}>
                Restore From Backup
              </h2>
              <p className={styles.subtitle}>
                Import a previously exported Tempus JSON backup file
              </p>
            </div>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={isRestoring}
            aria-label="Close dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.body}>
          <div
            className={styles.dropzone}
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              void handleFileSelected(event.dataTransfer.files?.[0]);
            }}
          >
            <div className={styles.dropzoneIcon}>
              <FileJson size={22} aria-hidden="true" />
            </div>
            <span className={styles.dropzoneTitle}>
              {selectedFileName ?? 'Choose a Tempus Backup (.json)'}
            </span>
            <span className={styles.dropzoneHint}>
              Click to browse or drag and drop a backup file exported from Tempus
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className={styles.hiddenInput}
              onChange={handleInputChange}
              aria-label="Select Tempus backup JSON file"
            />
          </div>

          {payload && (
            <>
              <div className={styles.successBox}>
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>
                  Backup file verified successfully (format v{payload.backupFormatVersion}). Review
                  the summary below before restoring.
                </span>
              </div>

              <div className={styles.summaryCard}>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Workspace Name</span>
                  <span className={styles.summaryValue}>{payload.workspace.name}</span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Workspace Key</span>
                  <span className={`${styles.summaryValue} ${styles.mono}`}>
                    {payload.workspace.workspaceKey}
                  </span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Exported On</span>
                  <span className={styles.summaryValue}>
                    {formatDateTime(payload.exportedAt)}
                  </span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Theme Preference</span>
                  <span className={styles.summaryValue} style={{ textTransform: 'capitalize' }}>
                    {payload.preferences.themePreference}
                  </span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>OJT Onboarding</span>
                  <span className={styles.summaryValue}>
                    {payload.extensions?.onboarding
                      ? payload.extensions.onboarding.status === 'completed'
                        ? 'Completed (included)'
                        : 'In progress (included)'
                      : 'Not included (Phase 2 backup)'}
                  </span>
                </div>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Attendance Records</span>
                  <span className={styles.summaryValue}>
                    {payload.extensions?.attendance
                      ? `${payload.extensions.attendance.records.length} record${
                          payload.extensions.attendance.records.length === 1 ? '' : 's'
                        } (included)`
                      : 'Not included (Phase 2/3 backup)'}
                  </span>
                </div>
              </div>

              <p className={styles.hint}>
                Note: Tempus backup files are plain, unencrypted JSON files for manual storage on
                your device.
              </p>

              {existingWorkspace && (
                <>
                  <div className={styles.warningBox}>
                    <AlertTriangle size={18} aria-hidden="true" />
                    <div className={styles.warningContent}>
                      <span className={styles.warningTitle}>
                        Active Workspace Detected: {existingWorkspace.name}
                      </span>
                      <span>
                        Restoring this backup will switch your active workspace to{' '}
                        <strong>{payload.workspace.name}</strong>. Your current workspace will be
                        marked inactive (archived) instead of silently deleted.
                      </span>
                      <div>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleExportCurrent()}
                          disabled={isExportingCurrent}
                        >
                          <Download size={14} aria-hidden="true" />
                          <span>
                            {isExportingCurrent ? 'Exporting…' : 'Export Current Backup First'}
                          </span>
                        </Button>
                      </div>
                      {exportedCurrentNote && (
                        <span className={styles.hint} style={{ color: 'var(--accent-text)' }}>
                          {exportedCurrentNote}
                        </span>
                      )}
                    </div>
                  </div>

                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={confirmReplace}
                      onChange={(event) => {
                        setConfirmReplace(event.target.checked);
                        if (error) setError(null);
                      }}
                    />
                    <span>
                      I confirm replacing the currently active workspace ({existingWorkspace.name})
                      with the selected backup ({payload.workspace.name}).
                    </span>
                  </label>
                </>
              )}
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
          <Button variant="ghost" size="md" onClick={onClose} disabled={isRestoring}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="md"
            disabled={!canSubmit}
            onClick={() => void handleRestore()}
          >
            <span>
              {isRestoring
                ? 'Restoring…'
                : existingWorkspace
                  ? 'Replace & Restore Workspace'
                  : 'Restore Workspace'}
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
}
