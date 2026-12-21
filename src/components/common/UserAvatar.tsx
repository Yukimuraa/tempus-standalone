import { useEffect, useState } from 'react';
import { getAvatarInitials } from '../../services/avatarService';
import styles from './UserAvatar.module.css';

interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  fallbackName?: string | null;
  size?: number;
  alt?: string;
  className?: string;
}

export function UserAvatar({
  src,
  name,
  fallbackName,
  size = 32,
  alt,
  className,
}: UserAvatarProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const initials = getAvatarInitials(name, fallbackName);
  const displayName = (name && name.trim()) || (fallbackName && fallbackName.trim()) || 'Tempus user';
  const showImage = Boolean(src && !imgError);
  const fontSize = Math.max(10, Math.round(size * 0.36));

  return (
    <span
      className={`${styles.avatar} ${className ?? ''}`}
      style={{ width: size, height: size, fontSize }}
      aria-label={showImage ? undefined : alt ?? `${displayName} avatar`}
    >
      {showImage ? (
        <img
          src={src!}
          alt={alt ?? `${displayName} profile picture`}
          className={styles.image}
          onError={() => setImgError(true)}
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}
