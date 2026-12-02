import { jwtVerify, SignJWT } from 'jose';

import { AuthenticationError } from '../errors/domain-error.js';

/** Which side of the product a token opens. One is never accepted on the other. */
export type Audience = 'agency' | 'platform';

/** Identity only. Permissions are read from the database on every request. */
export type AccessClaims = {
  subject: string;
  audience: Audience;
};

export interface AccessTokens {
  issue(claims: AccessClaims): Promise<string>;
  verify(token: string, audience: Audience): Promise<AccessClaims>;
}

export class JwtAccessTokens implements AccessTokens {
  private readonly secret: Uint8Array;

  constructor(
    secret: string,
    private readonly expiresIn: string,
  ) {
    this.secret = new TextEncoder().encode(secret);
  }

  issue({ subject, audience }: AccessClaims): Promise<string> {
    return new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(subject)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(this.expiresIn)
      .sign(this.secret);
  }

  async verify(token: string, audience: Audience): Promise<AccessClaims> {
    try {
      const { payload } = await jwtVerify(token, this.secret, {
        algorithms: ['HS256'],
        audience,
        requiredClaims: ['sub', 'exp'],
      });
      return { subject: String(payload.sub), audience };
    } catch (error) {
      throw new AuthenticationError('Invalid or expired token', { cause: error });
    }
  }
}
