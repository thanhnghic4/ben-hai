import type {
  CreateClassDto,
  ManagedClass,
  ManagedClassList,
  UpdateClassDto,
} from '@benhai/shared';
import { api } from './api';

/**
 * ════════════════════════════════════════════════════════════════
 *  LỚP HỌC, AS THE DESK SEES THEM
 * ════════════════════════════════════════════════════════════════
 *
 * `fetchClasses` in attendance-api answers the Sunday question — "which
 * classes may I open" — and is read by every phone in the parish every week.
 * These four answer the August question: what classes does this year have,
 * and let me make the ones it is missing.
 *
 * NOT CACHED IN INDEXEDDB. Nobody creates a class in a churchyard, and a
 * stale copy of "which classes exist" is worse than no copy on the screen
 * whose whole purpose is to find the ones that do not exist yet.
 */
export const fetchManagedClasses = (academicYearId?: string | null) =>
  api<ManagedClassList>(
    academicYearId
      ? `/classes/manage?academicYearId=${encodeURIComponent(academicYearId)}`
      : '/classes/manage',
  );

export const createClass = (dto: CreateClassDto) =>
  api<ManagedClass>('/classes', {
    method: 'POST',
    body: JSON.stringify(dto),
  });

export const updateClass = (classGroupId: string, dto: UpdateClassDto) =>
  api<ManagedClass>(`/classes/${classGroupId}`, {
    method: 'PATCH',
    body: JSON.stringify(dto),
  });

/**
 * Only ever an EMPTY class. The server refuses anything that has held an
 * enrolment or an attendance sheet, and the screen only offers the button
 * when `deletable` says so — but the server's refusal is the one that counts,
 * because the flag was computed when the page loaded.
 */
export const deleteClass = (classGroupId: string) =>
  api<{ classGroupId: string }>(`/classes/${classGroupId}`, {
    method: 'DELETE',
  });
