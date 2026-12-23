import React, { useState } from 'react';
import { Coffee } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '../common/BrandLogo';
import { Button } from '../common/Button';
import { BuyMeACoffeeModal } from '../common/BuyMeACoffeeModal';
import { VisitorCounter } from './VisitorCounter';
import styles from './FooterSection.module.css';

const CURRENT_YEAR = new Date().getFullYear();

export function FooterSection() {
  const location = useLocation();
  const navigate = useNavigate();
  const [supportOpen, setSupportOpen] = useState(false);

  const handleScrollTo = (id: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (location.pathname === '/' || location.pathname === '/landing') {
      const target = document.getElementById(id);
      if (target) {
        const top = target.getBoundingClientRect().top + window.scrollY - 76;
        window.scrollTo({ top, behavior: 'smooth' });
        return;
      }
    }
    navigate('/landing');
    window.setTimeout(() => {
      const target = document.getElementById(id);
      if (target) {
        const top = target.getBoundingClientRect().top + window.scrollY - 76;
        window.scrollTo({ top, behavior: 'smooth' });
      }
    }, 80);
  };

  return (
    <>
      <footer className={styles.footer}>
        <div className="tempus-container">
          <div className={styles.topSection}>
            <div className={styles.brandCol}>
              <div className={styles.brandRow}>
                <BrandLogo size={34} alt="Tempus Logo" />
                <span className={styles.brandName}>Tempus</span>
              </div>
              <p className={styles.summary}>
                Standalone offline-first OJT hours and attendance tracker built for student interns.
                Data stays locally on this device in your browser — without cloud sync or automatic
                multi-device recovery.
              </p>
              <div>
                <Button to="/setup" variant="secondary" size="sm">
                  Open Tempus Workspace
                </Button>
              </div>
            </div>

            <nav className={styles.columnsGrid} aria-label="Footer navigation">
              <div className={styles.column}>
                <h3 className={styles.colHeading}>Product</h3>
                <ul className={styles.linkList}>
                  <li>
                    <a href="#features" onClick={handleScrollTo('features')} className={styles.link}>
                      Features
                    </a>
                  </li>
                  <li>
                    <a
                      href="#how-it-works"
                      onClick={handleScrollTo('how-it-works')}
                      className={styles.link}
                    >
                      How It Works
                    </a>
                  </li>
                  <li>
                    <Link to="/about" className={styles.link}>
                      About Tempus
                    </Link>
                  </li>
                  <li>
                    <Link to="/help#install-tempus" className={styles.link}>
                      Install Tempus
                    </Link>
                  </li>
                </ul>
              </div>

              <div className={styles.column}>
                <h3 className={styles.colHeading}>Support</h3>
                <ul className={styles.linkList}>
                  <li>
                    <Link to="/feedback" className={styles.link}>
                      Feedback &amp; Ratings
                    </Link>
                  </li>
                  <li>
                    <Link to="/support" className={styles.link}>
                      Help &amp; Support
                    </Link>
                  </li>
                  <li>
                    <Link to="/setup" className={styles.link}>
                      Workspace Setup
                    </Link>
                  </li>
                  <li>
                    <button
                      type="button"
                      className={styles.linkButton}
                      onClick={() => setSupportOpen(true)}
                    >
                      <Coffee size={14} aria-hidden="true" />
                      <span>Buy Me a Coffee</span>
                    </button>
                  </li>
                </ul>
              </div>

              <div className={styles.column}>
                <h3 className={styles.colHeading}>Legal</h3>
                <ul className={styles.linkList}>
                  <li>
                    <Link to="/privacy" className={styles.link}>
                      Privacy Policy
                    </Link>
                  </li>
                  <li>
                    <Link to="/terms" className={styles.link}>
                      Terms of Service
                    </Link>
                  </li>
                </ul>
              </div>
            </nav>
          </div>

          <div className={styles.bottom}>
            <div className={styles.metaLeft}>
              <span>&copy; {CURRENT_YEAR} JOEMARIE DAMASING. All rights reserved.</span>
              <span className={styles.versionPill}>Tempus Standalone · v0.2.0</span>
            </div>
            <div className={styles.metaRight}>
              <VisitorCounter />
              <div className={styles.statusBadge}>
                <span className={styles.statusDot} aria-hidden="true" />
                <span>Local-First Architecture</span>
              </div>
            </div>
          </div>
        </div>
      </footer>

      <BuyMeACoffeeModal isOpen={supportOpen} onClose={() => setSupportOpen(false)} />
    </>
  );
}
