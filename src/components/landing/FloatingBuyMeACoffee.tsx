import { useState } from 'react';
import { Coffee } from 'lucide-react';
import { BuyMeACoffeeModal } from '../common/BuyMeACoffeeModal';
import styles from './FloatingBuyMeACoffee.module.css';

export function FloatingBuyMeACoffee() {
  const [supportOpen, setSupportOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className={styles.floatingBtn}
        onClick={() => setSupportOpen(true)}
        aria-label="Buy Me a Coffee — Support via Maya"
      >
        <Coffee size={20} className={styles.icon} aria-hidden="true" />
        <span>Buy Me a Coffee</span>
      </button>

      <BuyMeACoffeeModal isOpen={supportOpen} onClose={() => setSupportOpen(false)} />
    </>
  );
}
