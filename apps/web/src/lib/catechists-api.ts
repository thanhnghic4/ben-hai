import type {
  ArchivePersonDto,
  AssignCatechistDto,
  CatechistListResponse,
  CatechistProfilePayload,
  CreateAccountDto,
  CreateCatechistDto,
  EndAssignmentDto,
  TempPasswordPayload,
  UpdateAccountDto,
  UpdateCatechistDto,
  RemovePersonResult,
} from '@benhai/shared';
import { api } from './api';

/**
 * The catechist register. NOTHING here is cached in IndexedDB, for the same
 * reason as students-api.ts: this is a desk job done on WiFi, and the
 * offline layer exists for the churchyard.
 *
 * One extra reason applies only to this file: these payloads carry who holds
 * which login and which tier they sit in. That is precisely the thing not to
 * leave sitting in a shared phone's storage to save one request.
 */

export interface CatechistQuery {
  q?: string | null;
  level?: string | null;
  status?: string | null;
  classGroupId?: string | null;
  assignment?: 'ANY' | 'ASSIGNED' | 'UNASSIGNED';
  page?: number;
  pageSize?: number;
}

export function fetchCatechists(
  query: CatechistQuery,
): Promise<CatechistListResponse> {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.level) params.set('level', query.level);
  if (query.status) params.set('status', query.status);
  if (query.classGroupId) params.set('classGroupId', query.classGroupId);
  if (query.assignment && query.assignment !== 'ANY') {
    params.set('assignment', query.assignment);
  }
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  return api<CatechistListResponse>(`/catechists?${params.toString()}`);
}

export const fetchCatechist = (personId: string) =>
  api<CatechistProfilePayload>(`/catechists/${personId}`);

export const createCatechist = (dto: CreateCatechistDto) =>
  api<{ personId: string }>('/catechists', {
    method: 'POST',
    body: JSON.stringify(dto),
  });

export const updateCatechist = (personId: string, dto: UpdateCatechistDto) =>
  api<CatechistProfilePayload>(`/catechists/${personId}`, {
    method: 'PATCH',
    body: JSON.stringify(dto),
  });

/** Post a catechist to a class for the current academic year. */
export const assignCatechist = (personId: string, dto: AssignCatechistDto) =>
  api<CatechistProfilePayload>(`/catechists/${personId}/assignments`, {
    method: 'POST',
    body: JSON.stringify(dto),
  });

/**
 * End a posting on a date. Not a delete — the row survives so that the
 * attendance taken under it still has a catechist attached to it.
 */
export const endAssignment = (
  personId: string,
  enrollmentId: string,
  dto: EndAssignmentDto,
) =>
  api<CatechistProfilePayload>(
    `/catechists/${personId}/assignments/${enrollmentId}/end`,
    { method: 'PATCH', body: JSON.stringify(dto) },
  );

/**
 * ADMIN ONLY, all three.
 *
 * The two that return a TempPasswordPayload return the ONLY copy of that
 * password. It is held in the mutation result, shown on screen, and thrown
 * away when the panel closes — never written into the query cache, because
 * the query cache is what gets re-rendered by an unrelated screen later.
 */
export const createAccount = (personId: string, dto: CreateAccountDto) =>
  api<TempPasswordPayload>(`/catechists/${personId}/account`, {
    method: 'POST',
    body: JSON.stringify(dto),
  });

export const updateAccount = (personId: string, dto: UpdateAccountDto) =>
  api<CatechistProfilePayload>(`/catechists/${personId}/account`, {
    method: 'PATCH',
    body: JSON.stringify(dto),
  });

export const resetAccountPassword = (personId: string) =>
  api<TempPasswordPayload>(`/catechists/${personId}/account/reset-password`, {
    method: 'POST',
  });

/**
 * ════════════════════════════════════════════════════════════════
 *  LEAVING THE REGISTER — ADMIN ONLY
 * ════════════════════════════════════════════════════════════════
 *
 * "Cho nghỉ" is three writes in one: every posting closes on a date, the
 * login is switched off, and the person goes inactive. The middle one is the
 * one that actually stops a device — a person marked inactive whose account
 * still works can still sign in and open every class they held.
 *
 * The screens read `canManageRoster` off the profile rather than the role.
 */
export const archiveCatechist = (personId: string, dto: ArchivePersonDto) =>
  api<RemovePersonResult>(`/catechists/${personId}/archive`, {
    method: 'POST',
    body: JSON.stringify(dto),
  });

export const restoreCatechist = (personId: string) =>
  api<RemovePersonResult>(`/catechists/${personId}/restore`, { method: 'POST' });

/** Refused by the server the moment anything has been recorded. */
export const deleteCatechist = (personId: string) =>
  api<RemovePersonResult>(`/catechists/${personId}`, { method: 'DELETE' });
