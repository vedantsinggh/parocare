import type { FastifyReply, FastifyRequest } from 'fastify';

import { AuthenticationError, ForbiddenActionError } from '../../../shared/errors/domain-error.js';

export type CookiePolicy = {
  secure: boolean;
  allowedOrigins: readonly string[];
};

/**
 * Holds the refresh token where page scripts cannot read it, sent only to its own auth
 * routes and never from another site.
 */
export class RefreshCookie {
  constructor(
    private readonly name: string,
    private readonly path: string,
    private readonly policy: CookiePolicy,
  ) {}

  set(reply: FastifyReply, token: string, expires: Date): void {
    reply.setCookie(this.name, token, { ...this.options(), expires });
  }

  clear(reply: FastifyReply): void {
    reply.clearCookie(this.name, this.options());
  }

  /** Reads the token after refusing requests from origins that are not the app. */
  read(request: FastifyRequest): string | null {
    const { origin } = request.headers;
    if (origin && !this.policy.allowedOrigins.includes(origin)) {
      throw new ForbiddenActionError('ORIGIN_NOT_ALLOWED', 'Origin is not allowed');
    }
    return request.cookies[this.name] ?? null;
  }

  require(request: FastifyRequest): string {
    const token = this.read(request);
    if (!token) {
      throw new AuthenticationError('You are not signed in');
    }
    return token;
  }

  private options() {
    return {
      path: this.path,
      httpOnly: true,
      secure: this.policy.secure,
      sameSite: 'strict' as const,
    };
  }
}
