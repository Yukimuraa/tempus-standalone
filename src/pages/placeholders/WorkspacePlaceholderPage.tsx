import { HardDrive, type LucideIcon } from 'lucide-react';
import { PageLayout } from '../../components/layout/PageLayout';
import { useWorkspace } from '../../hooks/useWorkspace';
import styles from './PlaceholderPages.module.css';

interface WorkspacePlaceholderPageProps {
  title: string;
  description: string;
  cardTitle: string;
  cardBody: string;
  phaseLabel?: string;
  Icon: LucideIcon;
}

export function WorkspacePlaceholderPage({
  title,
  description,
  cardTitle,
  cardBody,
  phaseLabel = 'Phase 1 Placeholder',
  Icon,
}: WorkspacePlaceholderPageProps) {
  const { workspace } = useWorkspace();

  return (
    <PageLayout title={title} description={description}>
      <section className={styles.card} aria-label={cardTitle}>
        <div className={styles.iconBox}>
          <Icon size={24} aria-hidden="true" />
        </div>
        <span className={styles.phaseBadge}>{phaseLabel}</span>
        <h2 className={styles.heading}>{cardTitle}</h2>
        <p className={styles.body}>{cardBody}</p>
        {workspace && (
          <div className={styles.metaRow}>
            <span className={styles.metaPill}>
              <HardDrive size={14} aria-hidden="true" />
              <span>Workspace: {workspace.name}</span>
            </span>
            <span className={styles.metaPill}>Schema v{workspace.schemaVersion}</span>
          </div>
        )}
      </section>
    </PageLayout>
  );
}
