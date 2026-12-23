import {
  ArrowDown,
  Download,
  Info,
  Laptop,
  Monitor,
  Smartphone,
  TabletSmartphone,
} from 'lucide-react';
import styles from './InstallTempusGuide.module.css';

interface PlatformGuide {
  id: string;
  title: string;
  browser: string;
  Icon: typeof Smartphone;
  steps: Array<React.ReactNode>;
}

const PLATFORM_GUIDES: PlatformGuide[] = [
  {
    id: 'android',
    title: 'Android',
    browser: 'Recommended: Google Chrome',
    Icon: Smartphone,
    steps: [
      <>
        Open <strong>tempus-standalone.pages.dev</strong> in <strong>Google Chrome</strong>.
      </>,
      <>
        Tap the <strong>three-dot menu (⋮)</strong> in the top-right corner.
      </>,
      <>
        Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>, depending on your
        browser version).
      </>,
      <>Confirm the prompt when asked to install Tempus.</>,
      <>
        Launch <strong>Tempus</strong> directly from your home screen or app drawer.
      </>,
    ],
  },
  {
    id: 'ios',
    title: 'iPhone & iPad',
    browser: 'Recommended: Safari',
    Icon: TabletSmartphone,
    steps: [
      <>
        Open <strong>tempus-standalone.pages.dev</strong> in <strong>Safari</strong>.
      </>,
      <>
        Tap the <strong>Share</strong> button (square with an upward arrow).
      </>,
      <>
        Scroll down and tap <strong>Add to Home Screen</strong>.
      </>,
      <>
        Tap <strong>Add</strong> in the top-right corner to confirm.
      </>,
      <>
        Launch <strong>Tempus</strong> from your home screen like a regular app.
      </>,
    ],
  },
  {
    id: 'windows',
    title: 'Windows',
    browser: 'Google Chrome or Microsoft Edge',
    Icon: Monitor,
    steps: [
      <>
        Open <strong>tempus-standalone.pages.dev</strong> in <strong>Google Chrome</strong> or{' '}
        <strong>Microsoft Edge</strong>.
      </>,
      <>
        Click the <strong>Install</strong> icon inside the right side of the address bar.
      </>,
      <>
        If you don&apos;t see the icon: in Chrome open <strong>⋮ → Cast, save, and share → Install
        page as app…</strong>; in Edge open <strong>⋯ → Apps → Install this site as an app</strong>.
      </>,
      <>
        Click <strong>Install</strong> to confirm.
      </>,
      <>
        Launch <strong>Tempus</strong> from your Start Menu, desktop shortcut, or taskbar.
      </>,
    ],
  },
  {
    id: 'macos',
    title: 'macOS',
    browser: 'Safari, Chrome, or Edge',
    Icon: Laptop,
    steps: [
      <>
        Open <strong>tempus-standalone.pages.dev</strong> in your preferred browser.
      </>,
      <>
        <strong>Safari (macOS Sonoma or newer):</strong> Click <strong>File → Add to Dock…</strong>{' '}
        (or click <strong>Share → Add to Dock</strong>), then click <strong>Add</strong>.
      </>,
      <>
        <strong>Google Chrome:</strong> Click the <strong>Install</strong> icon in the address bar
        (or <strong>⋮ → Cast, save, and share → Install page as app…</strong>).
      </>,
      <>
        <strong>Microsoft Edge:</strong> Click the <strong>Install</strong> icon in the address bar
        (or <strong>⋯ → Apps → Install this site as an app</strong>).
      </>,
      <>
        Launch <strong>Tempus</strong> from your Dock, Launchpad, or Applications folder.
      </>,
    ],
  },
];

export function InstallTempusGuide() {
  return (
    <section
      id="install-tempus"
      className={styles.guide}
      aria-labelledby="install-tempus-guide-heading"
    >
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <span className={styles.iconBadge} aria-hidden="true">
            <Download size={18} />
          </span>
          <h2 id="install-tempus-guide-heading" className={styles.title}>
            Install Tempus on Your Device
          </h2>
        </div>
        <p className={styles.intro}>
          Tempus is a Progressive Web App (PWA). You can install it directly from your browser in
          seconds — <strong>no Google Play or Apple App Store download required</strong>.
        </p>
      </div>

      <div className={styles.platformGrid}>
        {PLATFORM_GUIDES.map(({ id, title, browser, Icon, steps }) => (
          <article key={id} className={styles.platformCard} aria-labelledby={`install-${id}-title`}>
            <div className={styles.platformHeader}>
              <span className={styles.platformIcon} aria-hidden="true">
                <Icon size={17} />
              </span>
              <div className={styles.platformMeta}>
                <h3 id={`install-${id}-title`} className={styles.platformTitle}>
                  {title}
                </h3>
                <span className={styles.browserHint}>{browser}</span>
              </div>
            </div>

            <ol className={styles.stepList}>
              {steps.map((content, index) => (
                <li key={index} className={styles.stepItem}>
                  <span className={styles.stepNumber} aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className={styles.stepText}>{content}</span>
                </li>
              ))}
            </ol>
          </article>
        ))}
      </div>

      <div className={styles.noteCard} role="note" aria-label="Installation and local data note">
        <Info size={18} className={styles.noteIcon} aria-hidden="true" />
        <div className={styles.noteBody}>
          <span className={styles.noteTitle}>Good to Know Before Installing</span>
          <ul className={styles.noteList}>
            <li>Installing Tempus gives you a fast, app-like window right from your home screen or desktop.</li>
            <li>
              <strong>Installation does not transfer private OJT data</strong> between devices — each
              browser and device keeps its own local IndexedDB storage.
            </li>
            <li>
              To move an existing workspace to a newly installed device, use{' '}
              <strong>Settings → Backup &amp; Restore</strong>.
            </li>
          </ul>
          <a href="#device-transfer" className={styles.inlineLink}>
            <span>Read the Data &amp; Device Transfer Guide</span>
            <ArrowDown size={14} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
