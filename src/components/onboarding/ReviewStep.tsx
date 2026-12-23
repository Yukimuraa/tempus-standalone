import { AlertTriangle, Pencil } from 'lucide-react';
import {
  calculateScheduleSummary,
  estimateOjtTimeline,
  formatHours,
  formatTime12Hour,
} from '../../services/scheduleCalculations';
import { DAYS_OF_WEEK, type OnboardingFormData } from '../../types/onboarding';
import { Button } from '../common/Button';
import styles from './OnboardingForms.module.css';

interface ReviewStepProps {
  data: OnboardingFormData;
  errors: Record<string, string>;
  onEditStep: (stepIndex: number) => void;
}

function displayOptional(value: string): string {
  return value.trim().length > 0 ? value.trim() : 'Not provided';
}

export function ReviewStep({ data, errors, onEditStep }: ReviewStepProps) {
  const scheduleSummary = calculateScheduleSummary(data.schedule);
  const timeline = estimateOjtTimeline(
    data.requirements.requiredHours,
    data.requirements.startDate,
    data.schedule,
  );
  const workingDayLabels = DAYS_OF_WEEK.filter(({ key }) =>
    scheduleSummary.enabledDays.includes(key),
  ).map((d) => d.shortLabel);
  const errorMessages = Object.values(errors);

  return (
    <div className={styles.stepSection}>
      <div className={styles.stepIntro}>
        <h2 className={styles.stepTitle}>Review &amp; Finish</h2>
        <p className={styles.stepDesc}>
          Double-check your OJT configuration before saving it to your local workspace. You can
          update any of these details later in Profile.
        </p>
      </div>

      {errorMessages.length > 0 && (
        <div className={styles.reviewErrorBox} role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <strong>Please complete the missing fields before finishing:</strong>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {errorMessages.slice(0, 6).map((msg, idx) => (
                <li key={idx}>{msg}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className={styles.reviewStack}>
        {/* Requirements */}
        <section className={styles.reviewCard} aria-label="OJT requirements summary">
          <div className={styles.reviewHeader}>
            <h3 className={styles.reviewTitle}>OJT Requirements</h3>
            <Button variant="ghost" size="sm" onClick={() => onEditStep(0)}>
              <Pencil size={14} aria-hidden="true" />
              <span>Edit</span>
            </Button>
          </div>
          <div className={styles.reviewGrid}>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Required Hours</span>
              <span className={styles.reviewValue}>{data.requirements.requiredHours} hrs</span>
            </div>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Starting Date</span>
              <span className={styles.reviewValue}>
                {timeline.startingDateLabel ?? displayOptional(data.requirements.startDate)}
              </span>
            </div>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Estimated Target Completion</span>
              <span className={styles.reviewValue}>
                {timeline.status === 'ready'
                  ? `${timeline.estimatedCompletionLabel} (${timeline.totalTrainingDays} days · ${timeline.durationLabel})`
                  : displayOptional(data.requirements.expectedCompletionDate)}
              </span>
            </div>
            <div className={`${styles.reviewItem} ${styles.reviewItemWide}`}>
              <span className={styles.reviewLabel}>Additional Requirements</span>
              <span className={styles.reviewValue}>
                {displayOptional(data.requirements.additionalRequirements)}
              </span>
            </div>
          </div>
        </section>

        {/* Working Schedule */}
        <section className={styles.reviewCard} aria-label="Working schedule summary">
          <div className={styles.reviewHeader}>
            <h3 className={styles.reviewTitle}>Working Schedule</h3>
            <Button variant="ghost" size="sm" onClick={() => onEditStep(1)}>
              <Pencil size={14} aria-hidden="true" />
              <span>Edit</span>
            </Button>
          </div>
          <div className={styles.reviewGrid}>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Schedule Type</span>
              <span className={styles.reviewValue} style={{ textTransform: 'capitalize' }}>
                {data.schedule.scheduleType}
              </span>
            </div>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Working Days</span>
              <span className={styles.reviewValue}>
                {workingDayLabels.length > 0 ? workingDayLabels.join(', ') : 'None selected'}
              </span>
            </div>
            {data.schedule.scheduleType === 'fixed' && (
              <>
                <div className={styles.reviewItem}>
                  <span className={styles.reviewLabel}>Shift Hours</span>
                  <span className={styles.reviewValue}>
                    {data.schedule.useCustomDailySchedules
                      ? 'Custom schedule per day'
                      : `${formatTime12Hour(data.schedule.defaultTimeIn)} – ${formatTime12Hour(
                          data.schedule.defaultTimeOut,
                        )}`}
                  </span>
                </div>
                <div className={styles.reviewItem}>
                  <span className={styles.reviewLabel}>Weekly Scheduled Hours</span>
                  <span className={styles.reviewValue}>
                    {scheduleSummary.weeklyWorkingHours !== null
                      ? formatHours(scheduleSummary.weeklyWorkingHours)
                      : 'Flexible'}
                  </span>
                </div>
              </>
            )}
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Break Setting</span>
              <span className={styles.reviewValue}>
                {data.schedule.defaultBreakMinutes} min (
                {data.schedule.deductBreak ? 'deducted' : 'not deducted'})
              </span>
            </div>
          </div>
        </section>

        {/* Academic */}
        <section className={styles.reviewCard} aria-label="Academic information summary">
          <div className={styles.reviewHeader}>
            <h3 className={styles.reviewTitle}>Academic Information</h3>
            <Button variant="ghost" size="sm" onClick={() => onEditStep(2)}>
              <Pencil size={14} aria-hidden="true" />
              <span>Edit</span>
            </Button>
          </div>
          <div className={styles.reviewGrid}>
            <div className={`${styles.reviewItem} ${styles.reviewItemWide}`}>
              <span className={styles.reviewLabel}>Student Full Name</span>
              <span className={styles.reviewValue}>
                {displayOptional(data.academic.studentFullName ?? '')}
              </span>
            </div>
            <div className={`${styles.reviewItem} ${styles.reviewItemWide}`}>
              <span className={styles.reviewLabel}>School / University</span>
              <span className={styles.reviewValue}>{displayOptional(data.academic.schoolName)}</span>
            </div>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>College / Department</span>
              <span className={styles.reviewValue}>
                {displayOptional(data.academic.collegeOrDepartment)}
              </span>
            </div>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Course / Program</span>
              <span className={styles.reviewValue}>
                {displayOptional(data.academic.courseProgram)}
              </span>
            </div>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Year &amp; Term</span>
              <span className={styles.reviewValue}>
                {displayOptional(data.academic.yearLevel)} ·{' '}
                {displayOptional(data.academic.semester)} ({displayOptional(data.academic.academicYear)})
              </span>
            </div>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Student ID / Coordinator</span>
              <span className={styles.reviewValue}>
                {displayOptional(data.academic.studentId)} ·{' '}
                {displayOptional(data.academic.coordinatorName)}
              </span>
            </div>
          </div>
        </section>

        {/* Company & Placement */}
        <section className={styles.reviewCard} aria-label="Company and placement summary">
          <div className={styles.reviewHeader}>
            <h3 className={styles.reviewTitle}>Company &amp; Placement</h3>
            <Button variant="ghost" size="sm" onClick={() => onEditStep(3)}>
              <Pencil size={14} aria-hidden="true" />
              <span>Edit</span>
            </Button>
          </div>
          <div className={styles.reviewGrid}>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Company / Organization</span>
              <span className={styles.reviewValue}>{displayOptional(data.company.companyName)}</span>
            </div>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Role / Department</span>
              <span className={styles.reviewValue}>
                {displayOptional(data.company.internshipRole)} ·{' '}
                {displayOptional(data.company.department)}
              </span>
            </div>
            <div className={`${styles.reviewItem} ${styles.reviewItemWide}`}>
              <span className={styles.reviewLabel}>Company Address</span>
              <span className={styles.reviewValue}>
                {displayOptional(data.company.companyAddress)}
              </span>
            </div>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Supervisor</span>
              <span className={styles.reviewValue}>
                {displayOptional(data.company.supervisorName)} (
                {displayOptional(data.company.supervisorPosition)})
              </span>
            </div>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Supervisor Contact</span>
              <span className={styles.reviewValue}>
                {displayOptional(data.company.supervisorContact)}
              </span>
            </div>
            <div className={styles.reviewItem}>
              <span className={styles.reviewLabel}>Placement Dates</span>
              <span className={styles.reviewValue}>
                {displayOptional(data.company.placementStartDate)} →{' '}
                {displayOptional(data.company.placementEndDate)}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
