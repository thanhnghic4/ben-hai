import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '@benhai/shared';

export const ROLES_KEY = 'roles';

/**
 * Restricts an endpoint to the listed roles.
 *
 * This is the coarse tier check only. It answers "may this kind of user do
 * this kind of thing", never "may this user touch THIS class" — for that,
 * call ClassScopeService.
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
