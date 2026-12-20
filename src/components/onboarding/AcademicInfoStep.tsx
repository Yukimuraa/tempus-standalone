import { SEMESTER_OPTIONS, YEAR_LEVEL_OPTIONS } from '../../services/onboardingService';
import type { AcademicInfoData } from '../../types/onboarding';
import styles from './OnboardingForms.module.css';

interface AcademicInfoStepProps {
  value: AcademicInfoData;
  errors: Record<string, string>;
  onChange: (next: AcademicInfoData) => void;
  hideIntro?: boolean;
}

export function AcademicInfoStep({
  value,
  errors,
  onChange,
  hideIntro = false,
}: AcademicInfoStepProps) {
  const update = <K extends keyof AcademicInfoData>(key: K, fieldValue: AcademicInfoData[K]) => {
    onChange({ ...value, [key]: fieldValue });
  };

  return (
    <div className={styles.stepSection}>
      {!hideIntro && (
        <div className={styles.stepIntro}>
          <h2 className={styles.stepTitle}>Academic Information</h2>
          <p className={styles.stepDesc}>
            Provide your school and program details so future reports and records reflect your
            academic placement accurately.
          </p>
        </div>
      )}

      <div className={styles.gridTwo}>
        <div className={`${styles.field} ${styles.gridFull}`}>
          <label htmlFor="academic-student-full-name" className={styles.label}>
            Student Full Name <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="academic-student-full-name"
            type="text"
            value={value.studentFullName ?? ''}
            onChange={(event) => update('studentFullName', event.target.value)}
            className={`${styles.input} ${
              errors['academic.studentFullName'] ? styles.inputError : ''
            }`}
            placeholder="e.g., Juan Dela Cruz"
          />
          {errors['academic.studentFullName'] && (
            <span className={styles.errorText} role="alert">
              {errors['academic.studentFullName']}
            </span>
          )}
        </div>

        <div className={`${styles.field} ${styles.gridFull}`}>
          <label htmlFor="academic-school" className={styles.label}>
            School / University Name <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="academic-school"
            type="text"
            value={value.schoolName}
            onChange={(event) => update('schoolName', event.target.value)}
            className={`${styles.input} ${errors['academic.schoolName'] ? styles.inputError : ''}`}
            placeholder="e.g., Carlos Hilado Memorial State University"
          />
          {errors['academic.schoolName'] && (
            <span className={styles.errorText} role="alert">
              {errors['academic.schoolName']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="academic-college" className={styles.label}>
            College / Department <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="academic-college"
            type="text"
            value={value.collegeOrDepartment}
            onChange={(event) => update('collegeOrDepartment', event.target.value)}
            className={`${styles.input} ${
              errors['academic.collegeOrDepartment'] ? styles.inputError : ''
            }`}
            placeholder="e.g., College of Computer Studies"
          />
          {errors['academic.collegeOrDepartment'] && (
            <span className={styles.errorText} role="alert">
              {errors['academic.collegeOrDepartment']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="academic-course" className={styles.label}>
            Course / Program <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="academic-course"
            type="text"
            value={value.courseProgram}
            onChange={(event) => update('courseProgram', event.target.value)}
            className={`${styles.input} ${
              errors['academic.courseProgram'] ? styles.inputError : ''
            }`}
            placeholder="e.g., BS Information Technology"
          />
          {errors['academic.courseProgram'] && (
            <span className={styles.errorText} role="alert">
              {errors['academic.courseProgram']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="academic-year-level" className={styles.label}>
            Year Level <span className={styles.requiredMark}>*</span>
          </label>
          <select
            id="academic-year-level"
            value={value.yearLevel}
            onChange={(event) => update('yearLevel', event.target.value)}
            className={`${styles.select} ${errors['academic.yearLevel'] ? styles.inputError : ''}`}
          >
            <option value="">Select year level</option>
            {YEAR_LEVEL_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          {errors['academic.yearLevel'] && (
            <span className={styles.errorText} role="alert">
              {errors['academic.yearLevel']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="academic-year" className={styles.label}>
            Academic Year <span className={styles.requiredMark}>*</span>
          </label>
          <input
            id="academic-year"
            type="text"
            value={value.academicYear}
            onChange={(event) => update('academicYear', event.target.value)}
            className={`${styles.input} ${
              errors['academic.academicYear'] ? styles.inputError : ''
            }`}
            placeholder="e.g., 2026-2027"
          />
          {errors['academic.academicYear'] && (
            <span className={styles.errorText} role="alert">
              {errors['academic.academicYear']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <label htmlFor="academic-semester" className={styles.label}>
            Semester <span className={styles.requiredMark}>*</span>
          </label>
          <select
            id="academic-semester"
            value={value.semester}
            onChange={(event) => update('semester', event.target.value)}
            className={`${styles.select} ${errors['academic.semester'] ? styles.inputError : ''}`}
          >
            <option value="">Select semester</option>
            {SEMESTER_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          {errors['academic.semester'] && (
            <span className={styles.errorText} role="alert">
              {errors['academic.semester']}
            </span>
          )}
        </div>

        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label htmlFor="academic-student-id" className={styles.label}>
              Student ID
            </label>
            <span className={styles.optionalBadge}>Optional</span>
          </div>
          <input
            id="academic-student-id"
            type="text"
            value={value.studentId}
            onChange={(event) => update('studentId', event.target.value)}
            className={styles.input}
            placeholder="e.g., 2023-00123"
          />
        </div>

        <div className={`${styles.field} ${styles.gridFull}`}>
          <div className={styles.labelRow}>
            <label htmlFor="academic-coordinator" className={styles.label}>
              OJT Coordinator Name
            </label>
            <span className={styles.optionalBadge}>Optional</span>
          </div>
          <input
            id="academic-coordinator"
            type="text"
            value={value.coordinatorName}
            onChange={(event) => update('coordinatorName', event.target.value)}
            className={styles.input}
            placeholder="e.g., Prof. Maria Santos"
          />
        </div>
      </div>
    </div>
  );
}
