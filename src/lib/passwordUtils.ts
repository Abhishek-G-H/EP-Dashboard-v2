import crypto from 'crypto';

export interface UserAccount {
  id: number;
  userid: string;
  role: 'admin' | 'admin_user' | 'viewer';
  passwordHash: string;
  salt: string;
  createdAt: Date;
  updatedAt: Date;
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const selectedSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, selectedSalt, 10000, 64, 'sha512').toString('hex');
  return { hash, salt: selectedSalt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  try {
    const candidateHash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
    const b1 = Buffer.from(candidateHash, 'hex');
    const b2 = Buffer.from(hash, 'hex');
    if (b1.length !== b2.length) return false;
    return crypto.timingSafeEqual(b1, b2);
  } catch (err) {
    return false;
  }
}
