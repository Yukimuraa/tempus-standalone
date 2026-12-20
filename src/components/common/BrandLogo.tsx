interface BrandLogoProps {
  size?: number;
  alt?: string;
}

export function BrandLogo({ size = 34, alt = 'Tempus Logo' }: BrandLogoProps) {
  const clamped = Math.min(Math.max(size, 24), 48);

  return (
    <img
      src="/brand-logo.png"
      alt={alt}
      width={clamped}
      height={clamped}
      style={{
        width: clamped,
        height: clamped,
        maxWidth: clamped,
        maxHeight: clamped,
        objectFit: 'contain',
        backgroundColor: 'transparent',
        display: 'block',
        flexShrink: 0,
      }}
    />
  );
}
