import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, Save } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { PageLayout } from '../../components/layout/PageLayout';
import { AcademicInfoStep } from '../../components/onboarding/AcademicInfoStep';
import { CompanyPlacementStep } from '../../components/onboarding/CompanyPlacementStep';
import { OjtRequirementsStep } from '../../components/onboarding/OjtRequirementsStep';
import { WorkingScheduleStep } from '../../components/onboarding/WorkingScheduleStep';
import { ProfilePictureSection } from '../../components/profile/ProfilePictureSection';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  buildFormDataFromBundle,
  OnboardingValidationError,
  updateOjtConfiguration,
  validateAllOnboardingSteps,
} from '../../services/onboardingService';
import type { OnboardingFormData } from '../../types/onboarding';
import styles from './ProfilePage.module.css';

type ProfileTab = 'requirements' | 'schedule' | 'academic' | 'company';

const TABS: Array<{ key: ProfileTab; label: string }> = [
  { key: 'requirements', label: 'OJT Requirements' },
  { key: 'schedule', label: 'Working Schedule' },
  { key: 'academic', label: 'Academic Info' },
  { key: 'company', label: 'Company & Placement' },
];

export function ProfilePage() {
  const {
    workspace,
    onboardingState,
    ojtProfile,
    workingSchedule,
    setOnboardingBundleState,
  } = useWorkspace();

  const [activeTab, setActiveTab] = useState<ProfileTab>('requirements');
  const [formData, setFormData] = useState<OnboardingFormData>(() =>
    buildFormDataFromBundle({
      state: onboardingState,
      profile: ojtProfile,
      schedule: workingSchedule,
    }),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  useEffect(() => {
    setFormData(
      buildFormDataFromBundle({
        state: onboardingState,
        profile: ojtProfile,
        schedule: workingSchedule,
      }),
    );
  }, [onboardingState, ojtProfile, workingSchedule]);

  if (!workspace) {
    return null;
  }

  const clearErrors = (prefix: string) => {
    setFeedback(null);
    setErrors((prev) => {
      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(prev)) {
        if (!key.startsWith(prefix)) {
          next[key] = value;
        }
      }
      return next;
    });
  };

  const handleReset = () => {
    setFormData(
      buildFormDataFromBundle({
        state: onboardingState,
        profile: ojtProfile,
        schedule: workingSchedule,
      }),
    );
    setErrors({});
    setFeedback(null);
  };

  const handleSave = async () => {
    setFeedback(null);
    const validation = validateAllOnboardingSteps(formData);
    if (!validation.isValid) {
      setErrors(validation.errors);
      const tabMap: ProfileTab[] = ['requirements', 'schedule', 'academic', 'company'];
      if (validation.firstInvalidStep !== null) {
        setActiveTab(tabMap[validation.firstInvalidStep]);
      }
      setFeedback({
        type: 'error',
        message: 'Please fix the highlighted validation errors before saving.',
      });
      return;
    }

    setErrors({});
    setIsSaving(true);

    try {
      const updated = await updateOjtConfiguration(workspace.id, formData);
      setOnboardingBundleState(updated);
      setFeedback({
        type: 'success',
        message:
          'OJT details updated locally. Your workspace ID, key, and historical records were preserved.',
      });
    } catch (err) {
      if (err instanceof OnboardingValidationError) {
        setErrors(err.fieldErrors);
        setFeedback({ type: 'error', message: err.message });
      } else {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Unable to save OJT changes.',
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <PageLayout
      title="OJT Profile & Requirements"
      description="Update your target hours, working schedule, academic info, and placement details."
      actions={
        <Button to="/app/dashboard" variant="secondary" size="sm">
          Back to Dashboard
        </Button>
      }
    >
      <div className={styles.stack}>
        <ProfilePictureSection />

        <div className={styles.tabs} role="tablist" aria-label="OJT profile sections">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`${styles.tabBtn} ${
                activeTab === tab.key ? styles.tabBtnActive : ''
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <section className={styles.card}>
          {activeTab === 'requirements' && (
            <OjtRequirementsStep
              value={formData.requirements}
              schedule={formData.schedule}
              errors={errors}
              onChange={(requirements) => {
                setFormData((prev) => ({ ...prev, requirements }));
                clearErrors('requirements.');
              }}
            />
          )}

          {activeTab === 'schedule' && (
            <WorkingScheduleStep
              value={formData.schedule}
              errors={errors}
              onChange={(schedule) => {
                setFormData((prev) => ({ ...prev, schedule }));
                clearErrors('schedule.');
              }}
            />
          )}

          {activeTab === 'academic' && (
            <AcademicInfoStep
              value={formData.academic}
              errors={errors}
              onChange={(academic) => {
                setFormData((prev) => ({ ...prev, academic }));
                clearErrors('academic.');
              }}
            />
          )}

          {activeTab === 'company' && (
            <CompanyPlacementStep
              value={formData.company}
              errors={errors}
              onChange={(company) => {
                setFormData((prev) => ({ ...prev, company }));
                clearErrors('company.');
              }}
            />
          )}

          {feedback && (
            <div
              className={`${styles.statusBanner} ${
                feedback.type === 'success' ? styles.statusSuccess : styles.statusError
              }`}
              role={feedback.type === 'error' ? 'alert' : 'status'}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 size={18} aria-hidden="true" />
              ) : (
                <AlertTriangle size={18} aria-hidden="true" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          <div className={styles.footer}>
            <span className={styles.note}>
              Updating these settings applies to future calculations without deleting or rewriting
              historical attendance records.
            </span>

            <div className={styles.footerActions}>
              <Button variant="ghost" size="md" onClick={handleReset} disabled={isSaving}>
                <RotateCcw size={15} aria-hidden="true" />
                <span>Discard</span>
              </Button>
              <Button variant="primary" size="md" onClick={() => void handleSave()} disabled={isSaving}>
                <Save size={15} aria-hidden="true" />
                <span>{isSaving ? 'Saving…' : 'Save Changes'}</span>
              </Button>
            </div>
          </div>
        </section>
      </div>
    </PageLayout>
  );
}
