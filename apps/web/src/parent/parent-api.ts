import type { ParentPortalPayload } from '@benhai/shared';

/**
 * The parent portal's own tiny API client.
 *
 * It does NOT reuse lib/api.ts, and the reason is not bundle size: that
 * module owns the catechist's access token in a module variable and attaches
 * an Authorization header to everything it sends. Importing it here would
 * put a staff credential and a public page in the same module scope, on a
 * shared family phone, for no benefit at all — this client has exactly one
 * credential and the browser keeps it in an httpOnly cookie the JavaScript
 * cannot read.
 */

export class ParentApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ParentApiError';
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api/parent${path}`, {
    ...init,
    // The cookie is scoped to /api/parent and travels on nothing else.
    credentials: 'include',
    headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    throw new ParentApiError(
      res.status,
      body?.message ?? 'Không kết nối được. Xin thử lại.',
    );
  }

  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

/** Spends the printed code. On success the browser holds the cookie. */
export const openSession = (code: string) =>
  call<void>('/session', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });

export const closeSession = () => call<void>('/session', { method: 'DELETE' });

export const fetchPortal = (academicYearId?: string) =>
  call<ParentPortalPayload>(
    academicYearId
      ? `/portal?academicYearId=${encodeURIComponent(academicYearId)}`
      : '/portal',
  );
