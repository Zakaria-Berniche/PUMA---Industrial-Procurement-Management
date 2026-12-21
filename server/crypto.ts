import crypto from 'crypto';

const PREFIX = 'enc:v1:';

/**
 * Derives a 32-byte AES-256 key using HKDF-SHA256 from CONFIG_ENCRYPTION_KEY (if set)
 * or from the validated server JWT secret with domain separation.
 */
export function deriveConfigKey(keyMaterial: string): Buffer {
  const material = (process.env.CONFIG_ENCRYPTION_KEY || '').trim() || keyMaterial;
  if (!material || material.length < 32) {
    throw new Error('Clé de chiffrement serveur invalide (minimum 32 caractères)');
  }
  const derived = crypto.hkdfSync(
    'sha256',
    Buffer.from(material, 'utf8'),
    Buffer.from('puma-config-salt-v1', 'utf8'),
    Buffer.from('puma-aes-256-gcm-secrets', 'utf8'),
    32
  );
  return Buffer.from(derived);
}

export function encryptSecret(plaintext: string, keyMaterial: string): string {
  const key = deriveConfigKey(keyMaterial);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(stored: string | undefined, keyMaterial: string): string {
  if (!stored) return '';
  if (!stored.startsWith(PREFIX)) {
    throw new Error('Format de secret chiffré invalide');
  }
  const parts = stored.slice(PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Secret chiffré corrompu');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = deriveConfigKey(keyMaterial);
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function isEncryptedSecret(val: string | undefined): boolean {
  return Boolean(val && val.startsWith(PREFIX));
}
