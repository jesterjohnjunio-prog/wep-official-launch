import 'server-only';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { deriveKey } from '../auth';
import { REF_ALPHABET, REF_PREFIX } from '../ticket';

/** What a certificate shows. */
export interface CertificateData {
  /** e.g. "WEP-OL-COP-7KQ3MX2A" */
  no: string;
  /** As the participant typed it; printed in capitals. */
  name: string;
  /** "Barangay Blue Ridge B, Quezon City", or an office/organization; may be empty. */
  affiliation: string;
}

/**
 * The certificate number for one participant: the same email and name always give the same number,
 * so sending the form twice updates one response instead of issuing a second certificate.
 */
export function certificateNumber(email: string, name: string) {
  const key = `${email.trim().toLowerCase()}|${name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
  const digest = createHmac('sha256', deriveKey('certificate-number')).update(key).digest();
  let code = '';
  for (let i = 0; i < 8; i++) code += REF_ALPHABET[digest[i] % REF_ALPHABET.length];
  return `${REF_PREFIX}-COP-${code}`;
}

/**
 * Certificate links carry the certificate inside them, encrypted and signed (AES-256-GCM), so a link
 * can be downloaded any time without looking anything up, can't be forged or altered, and doesn't
 * show the participant's name in the address.
 */
export function sealCertificate(d: CertificateData) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey('certificate-link'), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify([1, d.no, d.name, d.affiliation]), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

export function openCertificate(token: string): CertificateData | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 29 || raw.length > 2000) return null;
    const decipher = createDecipheriv('aes-256-gcm', deriveKey('certificate-link'), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const json = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    const [v, no, name, affiliation] = JSON.parse(json) as [number, string, string, string];
    return v === 1 && typeof no === 'string' && typeof name === 'string' ? { no, name, affiliation: affiliation ?? '' } : null;
  } catch {
    return null;
  }
}
