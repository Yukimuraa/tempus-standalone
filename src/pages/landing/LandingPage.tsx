import { useEffect } from 'react';
import { FeaturesSection } from '../../components/landing/FeaturesSection';
import { FloatingBuyMeACoffee } from '../../components/landing/FloatingBuyMeACoffee';
import { FooterSection } from '../../components/landing/FooterSection';
import { HeroSection } from '../../components/landing/HeroSection';
import { HowItWorksSection } from '../../components/landing/HowItWorksSection';
import { LandingNav } from '../../components/landing/LandingNav';
import { MobileShowcaseSection } from '../../components/landing/MobileShowcaseSection';

export function LandingPage() {
  useEffect(() => {
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const elements = document.querySelectorAll('.tempus-reveal');
    if (prefersReducedMotion || !('IntersectionObserver' in window)) {
      elements.forEach((el) => el.classList.add('is-revealed'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <div style={{ minHeight: '100vh', overflowX: 'clip', backgroundColor: 'var(--bg-canvas)' }}>
      <LandingNav />
      <main>
        <HeroSection />
        <FeaturesSection />
        <HowItWorksSection />
        <MobileShowcaseSection />
      </main>
      <FooterSection />
      <FloatingBuyMeACoffee />
    </div>
  );
}
