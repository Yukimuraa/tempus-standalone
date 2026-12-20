import { Check } from 'lucide-react';
import styles from './OnboardingStepper.module.css';

export interface OnboardingStepMeta {
  index: number;
  title: string;
  shortTitle: string;
}

export const ONBOARDING_STEPS: OnboardingStepMeta[] = [
  { index: 0, title: 'OJT Requirements', shortTitle: 'Requirements' },
  { index: 1, title: 'Working Schedule', shortTitle: 'Schedule' },
  { index: 2, title: 'Academic Information', shortTitle: 'Academic' },
  { index: 3, title: 'Company & Placement', shortTitle: 'Placement' },
  { index: 4, title: 'Review & Finish', shortTitle: 'Review' },
];

interface OnboardingStepperProps {
  currentStep: number;
  onSelectStep: (step: number) => void;
}

export function OnboardingStepper({ currentStep, onSelectStep }: OnboardingStepperProps) {
  const activeMeta = ONBOARDING_STEPS[currentStep] ?? ONBOARDING_STEPS[0];
  const progressPct = Math.round(((currentStep + 1) / ONBOARDING_STEPS.length) * 100);

  return (
    <nav aria-label="Onboarding progress">
      <div className={styles.stepper}>
        {ONBOARDING_STEPS.map((step) => {
          const isActive = step.index === currentStep;
          const isDone = step.index < currentStep;
          return (
            <button
              key={step.index}
              type="button"
              onClick={() => onSelectStep(step.index)}
              aria-current={isActive ? 'step' : undefined}
              className={`${styles.stepBtn} ${
                isActive ? styles.stepBtnActive : isDone ? styles.stepBtnDone : ''
              }`}
            >
              <span className={styles.stepCircle} aria-hidden="true">
                {isDone ? <Check size={14} /> : step.index + 1}
              </span>
              <span className={styles.stepMeta}>
                <span className={styles.stepIndex}>Step {step.index + 1}</span>
                <span className={styles.stepLabel}>{step.shortTitle}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className={styles.mobileProgress}>
        <div className={styles.mobileMeta}>
          <span>
            Step {currentStep + 1} of {ONBOARDING_STEPS.length}: {activeMeta.title}
          </span>
          <span className={styles.mobileSub}>{progressPct}%</span>
        </div>
        <div className={styles.mobileTrack} aria-hidden="true">
          <div className={styles.mobileFill} style={{ width: `${progressPct}%` }} />
        </div>
      </div>
    </nav>
  );
}
