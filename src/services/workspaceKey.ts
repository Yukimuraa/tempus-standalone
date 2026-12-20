const KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const WORKSPACE_KEY_REGEX = /^TMP-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/;

/**
 * Generates a unique workspace ID using the Web Crypto API.
 */
export function generateWorkspaceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  // Fallback using getRandomValues formatted as UUIDv4
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  throw new Error('Secure random ID generation is not available in this environment.');
}

/**
 * Generates a human-readable local workspace identifier (TMP-XXXX-XXXX).
 * This is a label/identifier only — NOT a password or cloud recovery credential.
 */
export function generateWorkspaceKey(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure random key generation is not available in this environment.');
  }

  let chars = '';
  for (let i = 0; i < 8; i += 1) {
    chars += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  }

  return `TMP-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function isValidWorkspaceKey(key: unknown): key is string {
  return typeof key === 'string' && WORKSPACE_KEY_REGEX.test(key.trim().toUpperCase());
}

export function normalizeWorkspaceKey(key: string): string {
  return key.trim().toUpperCase();
}
