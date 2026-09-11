import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Opts an endpoint out of the globally registered JwtAuthGuard.
 *
 * Authentication is global by default so that forgetting a guard fails
 * closed. Only three endpoints are legitimately public: the two probes and
 * login itself.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
