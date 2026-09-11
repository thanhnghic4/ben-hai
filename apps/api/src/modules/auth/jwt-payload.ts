import type { UserRole } from '@benhai/shared';

/**
 * What the access token carries — and, more importantly, what it does NOT.
 *
 * IDENTITY ONLY. `sub` and `personId` say who this is; `role` says what tier
 * they sit in. None of it grants access to a particular class.
 *
 * `classGroupId` MUST NOT live in here. The refresh token lasts 90 days
 * (catechists open the app once a week, so a short session is a nightmare —
 * see .env.example). A class assignment baked into a token would keep
 * granting access for three months after the catechist was moved off that
 * class, and nothing would surface the mistake. Class scope is resolved per
 * request from the Enrollment table instead — see ClassScopeService.
 */
export interface JwtPayload {
  /** User id. */
  sub: string;
  /** The person behind the account — needed to look up enrollments. */
  personId: string;
  role: UserRole;
}

declare module 'express' {
  interface Request {
    user?: JwtPayload;
  }
}
