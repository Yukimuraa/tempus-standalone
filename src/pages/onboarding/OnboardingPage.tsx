import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Save,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandLogo } from '../../components/common/BrandLogo';
import { Button } from '../../components/common/Button';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { AcademicInfoStep } from '../../components/onboarding/AcademicInfoStep';
import { CompanyPlacementStep } from '../../components/onboarding/CompanyPlacementStep';
import { OjtRequirementsStep } from '../../components/onboarding/OjtRequirementsStep';
import {
  ONBOARDING_STEPS,
  OnboardingStepper,
} from '../../components/onboarding/OnboardingStepper';
import { ReviewStep } from '../../components/onboarding/ReviewStep';
import { WorkingScheduleStep } from '../../components/onboarding/WorkingScheduleStep';
import { useWorkspace } from '../../hooks/useWorkspace';
import {
  completeOnboarding,
  createDefaultOnboardingFormData,
  OnboardingValidationError,
  saveOnboardingProgress,
  validateAcademicStep,
  validateAllOnboardingSteps,
  validateOnboardingStep,
} from '../../services/onboardingService';
import type { OnboardingFormData } from '../../types/onboarding';
import styles from './OnboardingPage.module.css';

export function OnboardingPage() {
  const { workspace, onboardingState, setOnboardingBundleState } = useWorkspace();
  const navigate = useNavigate();

  const [currentStep, setCurrentStep] = useState<number>(() => {
    const saved = onboardingState?.currentStep;
    if (typeof saved === 'number' && saved >= 0 && saved < ONBOARDING_STEPS.length) {
      return saved;
    }
    return 0;
  });

  const [formData, setFormData] = useState<OnboardingFormData>(() => {
    return onboardingState?.draft ?? createDefaultOnboardingFormData();
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    onboardingState?.draft ? 'saved' : 'idle',
  );

  const hasMountedRef = useRef(false);
  const lastWorkspaceIdRef = useRef<string | null>(workspace?.id ?? null);

  // Sync draft when switching workspaces (e.g., after backup restore)
  useEffect(() => {
    if (!workspace) return;
    if (lastWorkspaceIdRef.current !== workspace.id) {
      lastWorkspaceIdRef.current = workspace.id;
      setFormData(onboardingState?.draft ?? createDefaultOnboardingFormData());
      setCurrentStep(onboardingState?.currentStep ?? 0);
      setErrors({});
      setSubmitError(null);
    }
  }, [workspace, onboardingState]);

  // Debounced draft persistence to IndexedDB so progress survives leaving/refreshing
  useEffect(() => {
    if (!workspace) return;
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    const timeout = window.setTimeout(() => {
      setSaveState('saving');
      void saveOnboardingProgress(workspace.id, currentStep, formData)
        .then(() => {
          setSaveState('saved');
        })
        .catch(() => {
          setSaveState('error');
        });
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [workspace, currentStep, formData]);

  if (!workspace) {
    return null;
  }

  const persistImmediate = (nextStep: number, nextData: OnboardingFormData) => {
    setSaveState('saving');
    void saveOnboardingProgress(workspace.id, nextStep, nextData)
      .then(() => setSaveState('saved'))
      .catch(() => setSaveState('error'));
  };

  const clearStepErrors = (prefix: string) => {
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

  const handleNext = () => {
    setSubmitError(null);
    const stepErrors =
      currentStep === 2
        ? validateAcademicStep(formData.academic, { requireStudentFullName: true })
        : validateOnboardingStep(currentStep, formData);
    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return;
    }
    setErrors({});
    const nextStep = Math.min(ONBOARDING_STEPS.length - 1, currentStep + 1);
    setCurrentStep(nextStep);
    persistImmediate(nextStep, formData);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBack = () => {
    setSubmitError(null);
    setErrors({});
    const prevStep = Math.max(0, currentStep - 1);
    setCurrentStep(prevStep);
    persistImmediate(prevStep, formData);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectStep = (targetStep: number) => {
    if (targetStep === currentStep) return;
    setSubmitError(null);

    if (targetStep > currentStep && currentStep < 4) {
      const stepErrors =
      currentStep === 2
        ? validateAcademicStep(formData.academic, { requireStudentFullName: true })
        : validateOnboardingStep(currentStep, formData);
      if (Object.keys(stepErrors).length > 0) {
        setErrors(stepErrors);
        return;
      }
    }

    setErrors({});
    setCurrentStep(targetStep);
    persistImmediate(targetStep, formData);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFinish = async () => {
    setSubmitError(null);
    const validation = validateAllOnboardingSteps(formData);
    if (!validation.isValid) {
      setErrors(validation.errors);
      setSubmitError('Please review the highlighted fields before completing onboarding.');
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const bundle = await completeOnboarding(workspace.id, formData);
      setOnboardingBundleState(bundle);
      navigate('/app/dashboard', { replace: true });
    } catch (err) {
      if (err instanceof OnboardingValidationError) {
        setErrors(err.fieldErrors);
        setSubmitError(err.message);
      } else {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'Unable to save onboarding details. Please try again.',
        );
      }
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className="tempus-container">
          <div className={styles.headerInner}>
            <div className={styles.brandGroup}>
              <Link to="/landing" className={styles.brand}>
                <BrandLogo size={32} alt="Tempus Logo" />
                <span>Tempus</span>
              </Link>
              <span className={styles.workspaceBadge}>{workspace.name}</span>
            </div>

            <div className={styles.headerActions}>
              <Button to="/setup" variant="ghost" size="sm">
                Workspace Setup
              </Button>
              <ThemeToggle variant="compact" />
            </div>
          </div>
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.container}>
          <div className={styles.intro}>
            <div className={styles.titleBlock}>
              <span className="tempus-section-eyebrow">OJT Onboarding</span>
              <h1 className={styles.title}>Configure Your OJT Workspace</h1>
              <p className={styles.subtitle}>
                Complete these five quick steps to personalize your hours target, schedule, and
                placement records.
              </p>
            </div>

            <span
              className={`${styles.saveIndicator} ${
                saveState === 'saved' ? styles.saveIndicatorSaved : ''
              }`}
              aria-live="polite"
            >
              {saveState === 'saving' && (
                <>
                  <Save size={14} aria-hidden="true" />
                  <span>Saving progress…</span>
                </>
              )}
              {saveState === 'saved' && (
                <>
                  <CheckCircle2 size={14} aria-hidden="true" />
                  <span>Progress saved locally</span>
                </>
              )}
              {saveState === 'error' && (
                <>
                  <AlertTriangle size={14} aria-hidden="true" />
                  <span>Could not auto-save draft</span>
                </>
              )}
            </span>
          </div>

          <OnboardingStepper currentStep={currentStep} onSelectStep={handleSelectStep} />

          <section className={styles.card}>
            {currentStep === 0 && (
              <OjtRequirementsStep
                value={formData.requirements}
                schedule={formData.schedule}
                errors={errors}
                onChange={(requirements) => {
                  setFormData((prev) => ({ ...prev, requirements }));
                  clearStepErrors('requirements.');
                }}
              />
            )}

            {currentStep === 1 && (
              <WorkingScheduleStep
                value={formData.schedule}
                errors={errors}
                onChange={(schedule) => {
                  setFormData((prev) => ({ ...prev, schedule }));
                  clearStepErrors('schedule.');
                }}
              />
            )}

            {currentStep === 2 && (
              <AcademicInfoStep
                value={formData.academic}
                errors={errors}
                onChange={(academic) => {
                  setFormData((prev) => ({ ...prev, academic }));
                  clearStepErrors('academic.');
                }}
              />
            )}

            {currentStep === 3 && (
              <CompanyPlacementStep
                value={formData.company}
                errors={errors}
                onChange={(company) => {
                  setFormData((prev) => ({ ...prev, company }));
                  clearStepErrors('company.');
                }}
              />
            )}

            {currentStep === 4 && (
              <ReviewStep
                data={formData}
                errors={errors}
                onEditStep={(stepIdx) => {
                  setSubmitError(null);
                  setCurrentStep(stepIdx);
                  persistImmediate(stepIdx, formData);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {submitError && (
              <div className={styles.errorBanner} role="alert">
                <AlertTriangle size={18} aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            )}

            <div className={styles.footer}>
              <Button
                variant="secondary"
                size="md"
                onClick={handleBack}
                disabled={currentStep === 0 || isSubmitting}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Back</span>
              </Button>

              <div className={styles.footerRight}>
                {currentStep < ONBOARDING_STEPS.length - 1 ? (
                  <Button variant="primary" size="md" onClick={handleNext}>
                    <span>Continue</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                ) : (
                  <Button
                    variant="accent"
                    size="md"
                    onClick={() => void handleFinish()}
                    disabled={isSubmitting}
                  >
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>{isSubmitting ? 'Saving…' : 'Finish & Open Dashboard'}</span>
                  </Button>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
