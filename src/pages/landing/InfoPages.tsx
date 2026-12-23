import { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { BrandLogo } from '../../components/common/BrandLogo';
import { ThemeToggle } from '../../components/common/ThemeToggle';
import { DataTransferGuide } from '../../components/help/DataTransferGuide';
import { InstallTempusGuide } from '../../components/help/InstallTempusGuide';
import { FooterSection } from '../../components/landing/FooterSection';
import styles from './InfoPages.module.css';

interface InfoSection {
  heading: string;
  body: string;
}

interface InfoPageLayoutProps {
  eyebrow: string;
  title: string;
  intro: string;
  sections: InfoSection[];
}

function InfoPageLayout({ eyebrow, title, intro, sections }: InfoPageLayoutProps) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className="tempus-container">
          <div className={styles.headerInner}>
            <Link to="/landing" className={styles.brand}>
              <BrandLogo size={32} alt="Tempus Logo" />
              <span>Tempus</span>
            </Link>
            <div className={styles.headerActions}>
              <ThemeToggle variant="compact" />
            </div>
          </div>
        </div>
      </header>

      <main className={styles.main}>
        <div className="tempus-container">
          <article className={styles.article}>
            <Link to="/landing" className={styles.backLink}>
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back to Home</span>
            </Link>
            <div>
              <span className="tempus-section-eyebrow">{eyebrow}</span>
              <h1 className={styles.title} style={{ marginTop: 6 }}>
                {title}
              </h1>
            </div>
            <p className={styles.intro}>{intro}</p>
            <div className={styles.sectionList}>
              {sections.map((section) => (
                <section key={section.heading} className={styles.sectionItem}>
                  <h2 className={styles.sectionHeading}>{section.heading}</h2>
                  <p className={styles.sectionBody}>{section.body}</p>
                </section>
              ))}
            </div>
          </article>
        </div>
      </main>

      <FooterSection />
    </div>
  );
}

export function AboutPage() {
  return (
    <InfoPageLayout
      eyebrow="About"
      title="About Tempus Standalone"
      intro="Tempus Standalone Offline-First Edition is a browser-based companion designed to help student interns keep clear, well-organized records of their OJT hours, attendance, and training progress."
      sections={[
        {
          heading: 'Local-First by Design',
          body: 'Unlike traditional account-based trackers, this standalone edition stores your workspace directly in your browser using IndexedDB. You do not need to create an account, log in, or rely on an external backend server.',
        },
        {
          heading: 'No Automatic Cloud Sync',
          body: 'Your records stay on the specific browser and device where you create them. Tempus Standalone does not provide automatic cloud synchronization or multi-device account recovery.',
        },
        {
          heading: 'Current Release Scope',
          body: 'This Phase 1 release establishes the application foundation, design system, landing page, responsive shell, theme system, and PWA setup. Core attendance, onboarding, DTTR PDF generation, journal, and backup workflows are planned for subsequent phases.',
        },
      ]}
    />
  );
}

export function PrivacyPolicyPage() {
  return (
    <InfoPageLayout
      eyebrow="Legal"
      title="Privacy Policy"
      intro="Tempus Standalone is designed so your internship records remain under your direct control inside your local browser storage."
      sections={[
        {
          heading: 'Data Storage',
          body: 'Workspace metadata and future attendance records are stored locally in IndexedDB on your device. Theme preference is saved in localStorage solely to remember your light, dark, or system selection.',
        },
        {
          heading: 'No Remote Account or Tracking Server',
          body: 'Tempus Standalone does not transmit your OJT records to a Laravel backend, third-party database, or user authentication service.',
        },
        {
          heading: 'Your Responsibility for Backups',
          body: 'Clearing browser site data, uninstalling the browser, or losing access to your device can remove locally stored records. Once backup export is introduced in a later phase, keep regular copies of your own exports.',
        },
      ]}
    />
  );
}

export function TermsOfServicePage() {
  return (
    <InfoPageLayout
      eyebrow="Legal"
      title="Terms of Service"
      intro="By using Tempus Standalone Edition, you acknowledge how this local-first application stores and manages your internship records."
      sections={[
        {
          heading: 'Personal Record-Keeping Tool',
          body: 'Tempus is provided as a productivity tool to assist students with tracking hours, notes, and printable reports. Always verify your final submitted attendance sheets against your school and host company guidelines.',
        },
        {
          heading: 'Local Data Availability',
          body: 'Because Tempus operates without a remote server database, it cannot automatically recover data deleted from your browser storage or restore lost devices.',
        },
        {
          heading: 'Updates & Evolving Features',
          body: 'Tempus Standalone is built in phases. Installed Progressive Web App shells prompt you before refreshing to a newly published version so you remain in control of reloads.',
        },
      ]}
    />
  );
}

export function HelpSupportPage() {
  const { hash } = useLocation();

  useEffect(() => {
    const targetId = hash.replace(/^#/, '');
    if (targetId === 'device-transfer' || targetId === 'install-tempus') {
      const target = document.getElementById(targetId);
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [hash]);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className="tempus-container">
          <div className={styles.headerInner}>
            <Link to="/landing" className={styles.brand}>
              <BrandLogo size={32} alt="Tempus Logo" />
              <span>Tempus</span>
            </Link>
            <div className={styles.headerActions}>
              <ThemeToggle variant="compact" />
            </div>
          </div>
        </div>
      </header>

      <main className={styles.main}>
        <div className="tempus-container">
          <article className={styles.article}>
            <Link to="/landing" className={styles.backLink}>
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back to Home</span>
            </Link>
            <div>
              <span className="tempus-section-eyebrow">Support</span>
              <h1 className={styles.title} style={{ marginTop: 6 }}>
                Help &amp; Support
              </h1>
            </div>
            <p className={styles.intro}>
              Quick guidance for navigating Tempus Standalone Offline-First Edition.
            </p>
            <div className={styles.sectionList}>
              <section className={styles.sectionItem}>
                <h2 className={styles.sectionHeading}>Opening Your Workspace</h2>
                <p className={styles.sectionBody}>
                  Click &quot;Open Tempus Workspace&quot; from the landing page to visit the setup
                  screen. If a valid local workspace already exists in IndexedDB on this browser,
                  Tempus routes you directly to the workspace shell.
                </p>
              </section>
              <section className={styles.sectionItem}>
                <h2 className={styles.sectionHeading}>Switching Themes</h2>
                <p className={styles.sectionBody}>
                  Use the theme icon in the top navigation bar or visit Settings inside the
                  workspace shell to switch between Light, Dark, and System themes.
                </p>
              </section>
              <InstallTempusGuide />
              <DataTransferGuide />
              <section className={styles.sectionItem}>
                <h2 className={styles.sectionHeading}>Need Further Assistance?</h2>
                <p className={styles.sectionBody}>
                  For technical issues, institutional setup inquiries, or account questions, contact
                  our support desk:
                </p>
                <p className={styles.sectionBody} style={{ marginTop: 8 }}>
                  Email:{' '}
                  <a
                    href="mailto:dayonmakima@gmail.com"
                    style={{ color: 'var(--accent-text)', fontWeight: 700 }}
                  >
                    dayonmakima@gmail.com
                  </a>
                </p>
                <p className={styles.sectionBody} style={{ marginTop: 8 }}>
                  <strong>Developer / Maintainer:</strong> Joemarie Damasing
                </p>
              </section>
            </div>
          </article>
        </div>
      </main>

      <FooterSection />
    </div>
  );
}
