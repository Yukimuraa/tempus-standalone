import React, { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { Button } from '../common/Button';
import { ThemeToggle } from '../common/ThemeToggle';
import styles from './LandingNav.module.css';

const NAV_ITEMS = [
  { id: 'features', label: 'Features', href: '#features' },
  { id: 'how-it-works', label: 'How It Works', href: '#how-it-works' },
  { id: 'mobile-showcase', label: 'Mobile Preview', href: '#mobile-showcase' },
];

export function LandingNav() {
  const [activeSection, setActiveSection] = useState<string>('');
  const [isScrolled, setIsScrolled] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY;
      const total = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(total > 0 ? Math.min(100, Math.max(0, (scrollY / total) * 100)) : 0);
      setIsScrolled(scrollY > 12);

      let current = '';
      for (const item of NAV_ITEMS) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= 180 && rect.bottom >= 100) {
          current = item.id;
          break;
        }
      }
      setActiveSection(current);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleSectionClick = (id: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    setMobileMenuOpen(false);
    const target = document.getElementById(id);
    if (target) {
      const top = target.getBoundingClientRect().top + window.scrollY - 76;
      window.scrollTo({ top, behavior: 'smooth' });
      setActiveSection(id);
    }
  };

  return (
    <>
      <div
        className={styles.progressBar}
        style={{ width: `${scrollProgress}%` }}
        aria-hidden="true"
      />

      <header className={`${styles.header} ${isScrolled ? styles.headerScrolled : ''}`}>
        <div className="tempus-container">
          <div className={styles.inner}>
            <a
              href="#top"
              className={styles.brand}
              onClick={(event) => {
                event.preventDefault();
                setMobileMenuOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <BrandLogo size={34} alt="Tempus Logo" />
              <span className={styles.brandText}>Tempus</span>
            </a>

            <nav className={`${styles.navLinks} desktop-only`} aria-label="Primary navigation">
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={handleSectionClick(item.id)}
                  className={`${styles.navLink} ${
                    activeSection === item.id ? styles.navLinkActive : ''
                  }`}
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className={styles.actions}>
              <ThemeToggle variant="compact" />
              <Button to="/setup" variant="primary" size="sm" className="desktop-only">
                Open Tempus Workspace
              </Button>
              <button
                type="button"
                className={`${styles.menuButton} mobile-only`}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((prev) => !prev)}
              >
                {mobileMenuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className={`${styles.mobileMenu} mobile-only`} aria-label="Mobile navigation">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.id}
                href={item.href}
                onClick={handleSectionClick(item.id)}
                className={styles.mobileNavLink}
              >
                {item.label}
              </a>
            ))}
            <div className={styles.mobileCta}>
              <Button
                to="/setup"
                variant="primary"
                size="md"
                fullWidth
                onClick={() => setMobileMenuOpen(false)}
              >
                Open Tempus Workspace
              </Button>
            </div>
          </nav>
        )}
      </header>
    </>
  );
}
