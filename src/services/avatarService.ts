export const ALLOWED_AVATAR_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_AVATAR_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_AVATAR_DIMENSION = 512; // px
const MAX_AVATAR_DATA_URL_LENGTH = 2 * 1024 * 1024; // safety guard on restore

const AVATAR_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export class AvatarValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AvatarValidationError';
  }
}

export function isValidAvatarDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_AVATAR_DATA_URL_LENGTH &&
    AVATAR_DATA_URL_RE.test(value)
  );
}

export function validateAvatarFile(file: File): void {
  const type = (file.type || '').toLowerCase();
  const isAllowed = (ALLOWED_AVATAR_MIME_TYPES as readonly string[]).includes(type);
  if (!isAllowed) {
    throw new AvatarValidationError(
      'Unsupported image format. Please choose a JPG, PNG, or WebP image.',
    );
  }

  if (file.size <= 0) {
    throw new AvatarValidationError('The selected image file is empty.');
  }

  if (file.size > MAX_AVATAR_FILE_BYTES) {
    throw new AvatarValidationError(
      'Image is too large. Please select an image smaller than 5 MB.',
    );
  }
}

export function getAvatarInitials(
  fullName?: string | null,
  fallbackName?: string | null,
): string {
  const source = (fullName && fullName.trim()) || (fallbackName && fallbackName.trim()) || '';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TW';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new AvatarValidationError('Unable to read the selected image file.'));
      }
    };
    reader.onerror = () => {
      reject(new AvatarValidationError('Unable to read the selected image file.'));
    };
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new AvatarValidationError('Unable to decode the selected image.'));
    img.src = src;
  });
}

/**
 * Validates, center-crops to a square, and compresses an uploaded avatar image
 * to at most 512x512 px as an offline-safe data URL.
 */
export async function processAvatarImageFile(file: File): Promise<string> {
  validateAvatarFile(file);

  const rawDataUrl = await readFileAsDataUrl(file);
  let img: HTMLImageElement;
  try {
    img = await loadImage(rawDataUrl);
  } catch {
    throw new AvatarValidationError(
      'Could not process this image file. Please try another JPG, PNG, or WebP photo.',
    );
  }

  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  if (!naturalWidth || !naturalHeight) {
    throw new AvatarValidationError('The selected image has invalid dimensions.');
  }

  const cropSize = Math.min(naturalWidth, naturalHeight);
  const sx = Math.floor((naturalWidth - cropSize) / 2);
  const sy = Math.floor((naturalHeight - cropSize) / 2);
  const targetSize = Math.min(MAX_AVATAR_DIMENSION, cropSize);

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    // Fallback to raw data URL if canvas is unavailable (e.g., restricted environments)
    if (isValidAvatarDataUrl(rawDataUrl)) {
      return rawDataUrl;
    }
    throw new AvatarValidationError('Unable to prepare image canvas.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, targetSize, targetSize);

  // Prefer WebP for compact local storage, fallback to JPEG
  let output = canvas.toDataURL('image/webp', 0.86);
  if (!output.startsWith('data:image/webp;base64,')) {
    output = canvas.toDataURL('image/jpeg', 0.86);
  }

  if (!isValidAvatarDataUrl(output)) {
    throw new AvatarValidationError('Processed image could not be encoded safely.');
  }

  return output;
}
