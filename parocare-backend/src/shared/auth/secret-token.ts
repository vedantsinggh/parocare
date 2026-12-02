import { createHash, randomBytes } from 'node:crypto';

/** Opaque tokens for invitations, resets and sessions. Only the hash is stored. */
export interface SecretTokens {
  create(): { token: string; hash: string };
  hash(token: string): string;
}

export class RandomSecretTokens implements SecretTokens {
  create(): { token: string; hash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: this.hash(token) };
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
