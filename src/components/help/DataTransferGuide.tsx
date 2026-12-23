import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Download,
  Laptop,
  Smartphone,
  Upload,
} from 'lucide-react';
import styles from './DataTransferGuide.module.css';

function FlowDiagram({ direction }: { direction: 'laptop-to-phone' | 'phone-to-laptop' }) {
  const from = direction === 'laptop-to-phone' ? 'Laptop' : 'Phone';
  const to = direction === 'laptop-to-phone' ? 'Phone' : 'Laptop';
  const steps = [from, 'Export JSON', 'Transfer File', to, 'Restore JSON'];

  return (
    <div className={styles.flowCard} aria-label={`${from} to ${to} transfer flow`}>
      <span className={styles.flowHeading}>
        {direction === 'laptop-to-phone' ? (
          <>
            <Laptop size={15} aria-hidden="true" />
            <span>Laptop → Phone Flow</span>
          </>
        ) : (
          <>
            <Smartphone size={15} aria-hidden="true" />
            <span>Phone → Laptop Flow</span>
          </>
        )}
      </span>
      <div className={styles.flowSteps}>
        {steps.map((step, index) => (
          <span key={step} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span className={styles.flowPill}>{step}</span>
            {index < steps.length - 1 && (
              <ArrowRight size={14} className={styles.flowArrow} aria-hidden="true" />
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

const LAPTOP_TO_PHONE_STEPS: Array<React.ReactNode> = [
  <>
    Open Tempus on the <strong>laptop</strong> where your existing workspace is stored.
  </>,
  <>
    Go to <strong>Settings → Backup &amp; Restore</strong>.
  </>,
  <>
    Click <strong>Export Backup</strong> to download your workspace as a <code>.json</code> file.
  </>,
  <>
    Transfer that downloaded <code>.json</code> file to your phone using Google Drive, email, USB
    cable, Messenger/messaging saved files, or another trusted file-transfer method.
  </>,
  <>Open the official Tempus website on your phone browser.</>,
  <>
    Go to <strong>Settings → Backup &amp; Restore</strong> (or, if this is a brand-new phone setup
    with no workspace yet, use <strong>Workspace Setup</strong>).
  </>,
  <>
    Click <strong>Restore From Backup</strong>.
  </>,
  <>
    Tap <strong>Choose a Tempus Backup (.json)</strong> and select the transferred file.
  </>,
  <>
    Review the backup summary (workspace name, key, export date, onboarding, and attendance record
    count). If an active workspace already exists on the phone, check the confirmation box and
    click <strong>Replace &amp; Restore Workspace</strong>. Otherwise, click{' '}
    <strong>Restore Workspace</strong>.
  </>,
  <>
    Verify that your workspace name, profile, attendance/time logs, daily journal, calendar, DTTR
    templates, and reminder settings are all available.
  </>,
];

const PHONE_TO_LAPTOP_STEPS: Array<React.ReactNode> = [
  <>
    Open Tempus on your <strong>phone</strong>, go to <strong>Settings → Backup &amp; Restore</strong>,
    and tap <strong>Export Backup</strong> to save the <code>.json</code> file.
  </>,
  <>Transfer the downloaded JSON file from your phone to your laptop (Google Drive, email, USB, etc.).</>,
  <>Open Tempus in the browser on your laptop.</>,
  <>
    Go to <strong>Settings → Backup &amp; Restore</strong> (or <strong>Workspace Setup</strong> if
    no workspace exists yet on that browser).
  </>,
  <>
    Click <strong>Restore From Backup</strong>, select your transferred <code>.json</code> file,
    review the summary, confirm if replacing an existing workspace, and complete the restore.
  </>,
  <>Verify that your restored workspace, attendance records, journal, calendar, and settings match.</>,
];

export function DataTransferGuide() {
  return (
    <section
      id="device-transfer"
      className={styles.guide}
      aria-labelledby="data-transfer-guide-heading"
    >
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <span className={styles.iconBadge} aria-hidden="true">
            <ArrowLeftRight size={18} />
          </span>
          <h2 id="data-transfer-guide-heading" className={styles.title}>
            Data &amp; Device Transfer Guide
          </h2>
        </div>
        <p className={styles.intro}>
          Tempus stores your private workspace locally inside your browser using{' '}
          <strong>IndexedDB</strong>. Your records are <strong>not automatically synced</strong>{' '}
          between devices. Use <strong>JSON Backup &amp; Restore</strong> whenever you want to move
          your workspace between a laptop, phone, or different browser.
        </p>
      </div>

      <FlowDiagram direction="laptop-to-phone" />

      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <Download size={17} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
          <h3 className={styles.sectionTitle}>Transfer From Laptop to Phone</h3>
        </div>
        <ol className={styles.stepList}>
          {LAPTOP_TO_PHONE_STEPS.map((content, index) => (
            <li key={index} className={styles.stepItem}>
              <span className={styles.stepNumber} aria-hidden="true">
                {index + 1}
              </span>
              <span className={styles.stepText}>{content}</span>
            </li>
          ))}
        </ol>
      </div>

      <FlowDiagram direction="phone-to-laptop" />

      <div className={styles.sectionCard}>
        <div className={styles.sectionHeader}>
          <Upload size={17} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
          <h3 className={styles.sectionTitle}>Transfer From Phone to Laptop</h3>
        </div>
        <ol className={styles.stepList}>
          {PHONE_TO_LAPTOP_STEPS.map((content, index) => (
            <li key={index} className={styles.stepItem}>
              <span className={styles.stepNumber} aria-hidden="true">
                {index + 1}
              </span>
              <span className={styles.stepText}>{content}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className={styles.warningCard} role="note" aria-label="Important backup and data warnings">
        <div className={styles.warningHeader}>
          <AlertTriangle size={17} aria-hidden="true" />
          <span>Important Information &amp; Warnings</span>
        </div>
        <ul className={styles.warningList}>
          <li>
            A JSON backup is a <strong>portable, plain (unencrypted) copy</strong> of your
            workspace. Keep it somewhere private and safe.
          </li>
          <li>
            Data is stored separately by <strong>device, browser, and website address (origin)</strong>.
            Different browsers (e.g., Chrome vs. Safari) do not share IndexedDB storage, and{' '}
            <strong>localhost data is separate from the live Tempus website</strong>.
          </li>
          <li>
            Your <strong>Workspace Key</strong> is a local identifier only — it is{' '}
            <strong>not a password</strong> and cannot sync or recover your data from a server.
            Tempus has no traditional login or cloud account sync.
          </li>
          <li>
            <strong>Restoring does not merge workspaces.</strong> If an active workspace already
            exists on the target device, restoring switches your active workspace to the backup and
            marks the previous workspace inactive (archived) instead of silently deleting it. Always
            use <strong>Export Current Backup First</strong> before confirming a replacement.
          </li>
          <li>
            <strong>Keep your original JSON backup files</strong> until you have verified everything
            on the new device — and keep periodic copies as safety backups.
          </li>
          <li>
            <strong>Never clear browser site data or uninstall a browser</strong> without first
            exporting a fresh JSON backup, as doing so can permanently remove local records.
          </li>
        </ul>
      </div>
    </section>
  );
}
