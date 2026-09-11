/**
 * The API client.
 *
 * The access token lives in a module variable — in memory only, never in
 * localStorage. A token in localStorage is readable by any script that ends up
 * on the page; keeping it in memory means a refresh loses it, which is fine
 * because the refresh cookie is httpOnly and the browser replays it for us.
 *
 * In development, vite.config.ts proxies /api to localhost:3000, so requests
 * are same-origin and the refresh cookie just works. In production the two
 * live on sibling subdomains of one parent domain — the reason SameSite=Lax
 * is enough and Safari on iPhone stays out of the way.
 */

let accessToken: string | null = null;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};
export const getAccessToken = () => accessToken;

export interface FieldIssue {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly issues?: FieldIssue[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  if (init.body) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  return fetch(`/api${path}`, {
    ...init,
    // Required for the refresh cookie to travel at all.
    credentials: 'include',
    headers: { ...headers, ...(init.headers as Record<string, string>) },
  });
}

/**
 * Trades the refresh cookie for a new access token.
 * Returns false when there is no usable session — the caller shows the login
 * screen rather than treating it as an error.
 */
export async function refreshSession(): Promise<boolean> {
  const res = await request('/auth/refresh', { method: 'POST' });
  if (!res.ok) {
    accessToken = null;
    return false;
  }
  const data = (await res.json()) as { accessToken: string };
  accessToken = data.accessToken;
  return true;
}

/**
 * One retry on 401, and one only: the access token lives 15 minutes, so an
 * expired token during normal use is routine, not a failure. If the refresh
 * also fails the session is genuinely over.
 */
export async function api<T>(
  path: string,
  init: RequestInit = {},
  allowRetry = true,
): Promise<T> {
  let res = await request(path, init);

  if (res.status === 401 && allowRetry) {
    const refreshed = await refreshSession();
    if (refreshed) res = await request(path, init);
  }

  if (res.status === 204) return undefined as T;

  const body = (await res.json().catch(() => null)) as
    | { message?: string; issues?: FieldIssue[] }
    | null;

  if (!res.ok) {
    throw new ApiError(
      res.status,
      // The server's own `message` is Vietnamese and stays that way — it is
      // written where the rule lives and this client has no dictionary for
      // it. The FALLBACK, for a response that carried no message at all, is
      // deliberately language-neutral rather than Vietnamese-by-default.
      body?.message ?? `HTTP ${res.status}`,
      body?.issues,
    );
  }
  return body as T;
}
