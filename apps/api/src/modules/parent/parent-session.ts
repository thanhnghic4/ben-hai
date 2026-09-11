import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

export const PARENT_COOKIE = 'benhai_parent';

/** Long, because the alternative is a parent hunting for a paper slip in March. */
export const PARENT_SESSION_TTL = '180d';
export const PARENT_SESSION_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;

/**
 * What the parent cookie carries: one child, a marker saying what kind of
 * token this is, and a fingerprint of the code it was minted from.
 */
export interface ParentSession {
  /** The child's Person id. Never leaves the server — see ParentChildSummary. */
  sub: string;
  typ: 'parent';
  /** codeFingerprint() of the parentCode this session was opened with. */
  cf: string;
}

/**
 * ════════════════════════════════════════════════════════════════
 *  WHAT MAKES ROTATION ACTUALLY REVOKE
 * ════════════════════════════════════════════════════════════════
 *
 * A session that carried only a person id would OUTLIVE the code that
 * created it: rotating parentCode stops the old slip from opening a NEW
 * session, but every browser already holding a cookie would sail on for the
 * full 180 days. That is precisely backwards for the two cases rotation
 * exists to handle — a slip lost in a schoolbag, and a family where somebody
 * should no longer be reading the child's record. In both, the browser that
 * must lose access is one that already has a cookie.
 *
 * So the session carries a fingerprint of the code and ParentService
 * re-checks it against the database on every request. Rotate the code and
 * every cookie minted from the old one fails at its next call.
 *
 * A HASH, NOT THE CODE ITSELF. The cookie is httpOnly and path-scoped, but a
 * cookie that leaked would then hand over a credential that can be TYPED
 * INTO ANY BROWSER and outlives the cookie — a strictly worse loss than the
 * session. Truncated to 16 hex characters (64 bits): this is compared
 * against a value the server just read for a person it has already
 * identified, so it needs to resist accidental collision, not search.
 */
export function codeFingerprint(code: string): string {
  return createHash('sha256').update(code).digest('hex').slice(0, 16);
}

/**
 * ════════════════════════════════════════════════════════════════
 *  A SECOND KIND OF TOKEN, AND WHY IT NEEDS ITS OWN SECRET
 * ════════════════════════════════════════════════════════════════
 *
 * JWT_PARENT_SECRET is a THIRD secret alongside the access and refresh ones,
 * and it is not tidiness. JwtAuthGuard verifies against JWT_ACCESS_SECRET and
 * then casts the payload straight to JwtPayload with no check on its shape.
 * Sign a parent token with that same secret and it verifies there too: the
 * guard would hand every authenticated endpoint a `request.user` whose `role`
 * is undefined and whose `sub` is a child's person id. RolesGuard stops the
 * admin routes, but every route that only asks "are you signed in" — the
 * roster, the profile, the class list — would let it straight through.
 *
 * The `typ` claim is checked below as a second lock, but a separate signing
 * key is the one that holds if somebody later forgets to check a claim.
 *
 * There is deliberately NO revocation list. A parish of 30 catechists
 * revokes by rotating the child's parentCode, which orphans every cookie
 * ever minted from it at the next request — see ParentService.resolve, which
 * re-reads the child on every single call rather than trusting the token to
 * still describe a real, active enrolment.
 */
export function parentSecret(): string {
  const secret = process.env.JWT_PARENT_SECRET;
  if (!secret) {
    // Fail closed and fail LOUD. Falling back to the access secret is the
    // one shortcut that must never exist here; falling back to a constant
    // would be worse still, since every deployment would share it.
    throw new Error(
      'JWT_PARENT_SECRET chưa được đặt — cổng phụ huynh không thể chạy (xem .env.example)',
    );
  }
  return secret;
}

@Injectable()
export class ParentGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = (request.cookies as Record<string, string> | undefined)?.[
      PARENT_COOKIE
    ];
    if (!token) throw new UnauthorizedException('Chưa nhập mã');

    let payload: ParentSession;
    try {
      payload = await this.jwt.verifyAsync<ParentSession>(token, {
        secret: parentSecret(),
      });
    } catch {
      throw new UnauthorizedException('Mã đã hết hạn, xin nhập lại');
    }

    // Belt and braces against the confusion described above: even holding the
    // parent secret, a token that is not stamped as a parent token is refused.
    // `cf` is required here but VERIFIED IN THE SERVICE, which is the layer
    // that reads the person — a guard that hit the database on every request
    // would just be the service, one file earlier.
    if (payload.typ !== 'parent' || !payload.sub || !payload.cf) {
      throw new UnauthorizedException('Phiên không hợp lệ');
    }

    request.parentSession = payload;
    return true;
  }
}

export const CurrentParent = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ParentSession => {
    const request = context.switchToHttp().getRequest<Request>();
    return request.parentSession as ParentSession;
  },
);

declare module 'express' {
  interface Request {
    /** Set by ParentGuard. Never set on a staff request — that one is `user`. */
    parentSession?: ParentSession;
  }
}
