import { useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Trash2, Upload } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  AvatarValidationError,
  processAvatarImageFile,
} from '../../services/avatarService';
import { updateWorkspaceAvatar } from '../../services/workspaceService';
import { Button } from '../common/Button';
import { UserAvatar } from '../common/UserAvatar';
import styles from './ProfilePictureSection.module.css';

export function ProfilePictureSection() {
  const { workspace, preferences, ojtProfile, setActiveWorkspaceState } = useWorkspace();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  if (!workspace) return null;

  const fullName = ojtProfile?.academic.studentFullName?.trim() || workspace.name;
  const savedPhoto = workspace.avatarDataUrl ?? null;
  const shownPhoto = pendingPreview ?? savedPhoto;

  const triggerPicker = () => {
    setFeedback(null);
    if (inputRef.current) {
      inputRef.current.value = '';
      inputRef.current.click();
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setFeedback(null);
    setIsProcessing(true);
    try {
      const processed = await processAvatarImageFile(file);
      setPendingPreview(processed);
    } catch (err) {
      setPendingPreview(null);
      setFeedback({
        type: 'error',
        message:
          err instanceof AvatarValidationError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Unable to process the selected image.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCancelPreview = () => {
    setPendingPreview(null);
    setFeedback(null);
  };

  const handleSavePhoto = async () => {
    if (!pendingPreview) return;
    setFeedback(null);
    setIsSaving(true);
    try {
      const updated = await updateWorkspaceAvatar(workspace.id, pendingPreview);
      setActiveWorkspaceState(updated, preferences);
      setPendingPreview(null);
      setFeedback({
        type: 'success',
        message: 'Profile picture saved locally.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save profile picture.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemovePhoto = async () => {
    setFeedback(null);
    setIsSaving(true);
    try {
      const updated = await updateWorkspaceAvatar(workspace.id, null);
      setActiveWorkspaceState(updated, preferences);
      setPendingPreview(null);
      setFeedback({
        type: 'success',
        message: 'Profile picture removed.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to remove profile picture.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className={styles.card} aria-label="Profile picture">
      <div className={styles.identity}>
        <UserAvatar
          src={shownPhoto}
          name={ojtProfile?.academic.studentFullName}
          fallbackName={workspace.name}
          size={80}
          alt={
            pendingPreview
              ? `${fullName} profile picture preview`
              : `${fullName} profile picture`
          }
        />
        <div className={styles.meta}>
          <span className={styles.sectionLabel}>Profile Picture</span>
          <h2 className={styles.displayName}>{fullName}</h2>
          <p className={styles.helper}>JPG, PNG, or WebP · Max 5 MB · Stored locally offline</p>
          {pendingPreview && (
            <span className={styles.previewHint}>Preview ready — click Save Photo to apply.</span>
          )}
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Choose profile picture"
        className={styles.hiddenInput}
        onChange={(e) => void handleFileChange(e)}
      />

      <div className={styles.actions}>
        {pendingPreview ? (
          <>
            <Button
              variant="accent"
              size="sm"
              disabled={isSaving}
              onClick={() => void handleSavePhoto()}
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>{isSaving ? 'Saving…' : 'Save Photo'}</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={isSaving}
              onClick={handleCancelPreview}
            >
              Cancel
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={isProcessing || isSaving}
              onClick={triggerPicker}
            >
              {savedPhoto ? (
                <>
                  <Camera size={14} aria-hidden="true" />
                  <span>{isProcessing ? 'Processing…' : 'Change Photo'}</span>
                </>
              ) : (
                <>
                  <Upload size={14} aria-hidden="true" />
                  <span>{isProcessing ? 'Processing…' : 'Upload Photo'}</span>
                </>
              )}
            </Button>
            {savedPhoto && (
              <Button
                variant="ghost"
                size="sm"
                disabled={isSaving || isProcessing}
                onClick={() => void handleRemovePhoto()}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Remove Photo</span>
              </Button>
            )}
          </>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`${styles.feedbackRow} ${
            feedback.type === 'success' ? styles.feedbackSuccess : styles.feedbackError
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 size={15} aria-hidden="true" />
          ) : (
            <AlertTriangle size={15} aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}
    </section>
  );
}
