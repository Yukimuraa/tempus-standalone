import type { CompanyPlacementData } from '../../types/onboarding';
import styles from './OnboardingForms.module.css';

interface CompanyPlacementStepProps {
  value: CompanyPlacementData;
  errors: Record<string, string>;
  onChange: (next: CompanyPlacementData) => void;
  hideIntro?: boolean;
}

export function CompanyPlacementStep({
  value,
  errors,
  onChange,
  hideIntro = false,
}: CompanyPlacementStepProps) {
  const update = <K extends keyof CompanyPlacementData>(
    key: K,
    fieldValue: CompanyPlacementData[K],
  ) => {
    onChange({ ...value, [key]: fieldValue });
  };

  return (
    <div className={styles.stepSection}>
      {!hideIntro && (
        <div className={styles.stepIntro}>
          <h2 className={styles.stepTitle}>Company &amp; Placement Information</h2>
          <p className={styles.stepDesc}>
            Enter your host organization and supervisor details. Contact details and placement end
            date are optional.
          </p>
        </div>
      )}

      <div className={styles.gridTwo}>
        <div className={`${styles.field} ${styles.gridFull}`}>
          <label htmlFor="company-name" className={styles.label}>
            Company / Host Organization <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="company-name"
            type="text"
            value={value.companyName}
            onChange={(event) => update('companyName', event.target.value)}
            className={`${styles.input} ${errors['company.companyName'] ? styles.inputError : ''}`}
            placeholder="e.g., Northstar Software Solutions"
          />
          {errors['company.companyName'] && (
            <span className={styles.errorText} role="alert">
              {errors['company.companyName']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="company-department" className={styles.label}>
            Department <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="company-department"
            type="text"
            value={value.department}
            onChange={(event) => update('department', event.target.value)}
            className={`${styles.input} ${errors['company.department'] ? styles.inputError : ''}`}
            placeholder="e.g., Product Engineering"
          />
          {errors['company.department'] && (
            <span className={styles.errorText} role="alert">
              {errors['company.department']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="company-role" className={styles.label}>
            Internship Role / Position <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="company-role"
            type="text"
            value={value.internshipRole}
            onChange={(event) => update('internshipRole', event.target.value)}
            className={`${styles.input} ${
              errors['company.internshipRole'] ? styles.inputError : ''
            }`}
            placeholder="e.g., Frontend Developer Intern"
          />
          {errors['company.internshipRole'] && (
            <span className={styles.errorText} role="alert">
              {errors['company.internshipRole']}
            </span>
          )}
        </div>

        <div className={`${styles.field} ${styles.gridFull}`}>
          <label htmlFor="company-address" className={styles.label}>
            Company Address <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="company-address"
            type="text"
            value={value.companyAddress}
            onChange={(event) => update('companyAddress', event.target.value)}
            className={`${styles.input} ${
              errors['company.companyAddress'] ? styles.inputError : ''
            }`}
            placeholder="Street, Barangay, City, Province"
          />
          {errors['company.companyAddress'] && (
            <span className={styles.errorText} role="alert">
              {errors['company.companyAddress']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="supervisor-name" className={styles.label}>
            Supervisor Name <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="supervisor-name"
            type="text"
            value={value.supervisorName}
            onChange={(event) => update('supervisorName', event.target.value)}
            className={`${styles.input} ${
              errors['company.supervisorName'] ? styles.inputError : ''
            }`}
            placeholder="e.g., Juan Dela Cruz"
          />
          {errors['company.supervisorName'] && (
            <span className={styles.errorText} role="alert">
              {errors['company.supervisorName']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="supervisor-position" className={styles.label}>
            Supervisor Position <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="supervisor-position"
            type="text"
            value={value.supervisorPosition}
            onChange={(event) => update('supervisorPosition', event.target.value)}
            className={`${styles.input} ${
              errors['company.supervisorPosition'] ? styles.inputError : ''
            }`}
            placeholder="e.g., Engineering Manager"
          />
          {errors['company.supervisorPosition'] && (
            <span className={styles.errorText} role="alert">
              {errors['company.supervisorPosition']}
            </span>
          )}
        </div>

        <div className={`${styles.field} ${styles.gridFull}`}>
          <div className={styles.labelRow}>
            <label htmlFor="supervisor-contact" className={styles.label}>
              Supervisor Contact Information
            </label>
            <span className={styles.optionalBadge}>Optional</span>
          </div>
          <input
            id="supervisor-contact"
            type="text"
            value={value.supervisorContact}
            onChange={(event) => update('supervisorContact', event.target.value)}
            className={styles.input}
            placeholder="Phone number or email address (optional)"
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="placement-start-date" className={styles.label}>
            Placement Start Date <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="placement-start-date"
            type="date"
            value={value.placementStartDate}
            onChange={(event) => update('placementStartDate', event.target.value)}
            className={`${styles.input} ${
              errors['company.placementStartDate'] ? styles.inputError : ''
            }`}
          />
          {errors['company.placementStartDate'] && (
            <span className={styles.errorText} role="alert">
              {errors['company.placementStartDate']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label htmlFor="placement-end-date" className={styles.label}>
              Placement End Date
            </label>
            <span className={styles.optionalBadge}>Optional</span>
          </div>
          <input
            id="placement-end-date"
            type="date"
            value={value.placementEndDate}
            min={value.placementStartDate || undefined}
            onChange={(event) => update('placementEndDate', event.target.value)}
            className={`${styles.input} ${
              errors['company.placementEndDate'] ? styles.inputError : ''
            }`}
          />
          {errors['company.placementEndDate'] && (
            <span className={styles.errorText} role="alert">
              {errors['company.placementEndDate']}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
