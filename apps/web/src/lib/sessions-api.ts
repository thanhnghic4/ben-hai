import type {
  AcademicYearSummary,
  AttendanceWeekDetail,
  AttendanceWeekSummary,
  CreateAcademicYearDto,
  ReopenAcademicYearDto,
  SessionSchedulePlan,
  StudySessionSummary,
  UpdateAcademicYearDto,
  UpdateAttendanceWeeksDto,
  UpdateSessionDto,
} from '@benhai/shared';
import { api } from './api';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE CALENDAR, AND WHAT WAS DONE WITH IT
 * ════════════════════════════════════════════════════════════════
 *
 * Two features that look unrelated on the menu and are the same subject: how
 * many weeks the year has (the admin's calendar) and which of them were
 * actually marked (everyone's review screen). One is the denominator of every
 * attendance score, the other is how you find out that the denominator is
 * about to be wrong.
 *
 * NOT CACHED IN INDEXEDDB, unlike the attendance sheet itself. Both are desk
 * questions asked with a network — nobody draws next year's calendar in a
 * churchyard — and a stale copy of "which weeks are done" is worse than no
 * copy, because it is the one screen a person consults precisely to be told
 * something has been missed.
 */

export const fetchSessions = () => api<StudySessionSummary[]>('/sessions');

/**
 * ════════════════════════════════════════════════════════════════
 *  THE ACADEMIC YEARS
 * ════════════════════════════════════════════════════════════════
 *
 * The list is ALREADY SCOPED by the server: a catechist is sent exactly one
 * row, the current year. So a screen can render whatever comes back without
 * asking who is looking — and the picker simply does not appear when there is
 * only one year to pick.
 */
export const fetchAcademicYears = () =>
  api<AcademicYearSummary[]>('/academic-years');

export const createAcademicYear = (dto: CreateAcademicYearDto) =>
  api<AcademicYearSummary>('/academic-years', {
    method: 'POST',
    body: JSON.stringify(dto),
  });

export const updateAcademicYear = (
  academicYearId: string,
  dto: UpdateAcademicYearDto,
) =>
  api<AcademicYearSummary>(`/academic-years/${academicYearId}`, {
    method: 'PATCH',
    body: JSON.stringify(dto),
  });

/** The one write that moves every screen in the parish. Its own route. */
export const setCurrentAcademicYear = (academicYearId: string) =>
  api<AcademicYearSummary>(`/academic-years/${academicYearId}/current`, {
    method: 'POST',
  });

/** Đóng niên khóa: lock the whole register. Its own route, like the switch. */
export const closeAcademicYear = (academicYearId: string) =>
  api<AcademicYearSummary>(`/academic-years/${academicYearId}/close`, {
    method: 'POST',
  });

/** The way back out of a close, with the reason the audit trail keeps. */
export const reopenAcademicYear = (
  academicYearId: string,
  dto: ReopenAcademicYearDto,
) =>
  api<AcademicYearSummary>(`/academic-years/${academicYearId}/reopen`, {
    method: 'POST',
    body: JSON.stringify(dto),
  });

/**
 * ════════════════════════════════════════════════════════════════
 *  THE WEEKS OF ONE YEAR
 * ════════════════════════════════════════════════════════════════
 *
 * Under /academic-years, not /sessions: the weeks are part of the year, and
 * the range they run over was settled when the year was created. All that is
 * left to change is which of them are off.
 *
 * The read opens on the weeks ALREADY off. A form that starts blank is a form
 * that gets submitted blank, and the save below means "these are all the weeks
 * off" — so a blank submission would turn every break in the year back on.
 */
export const fetchYearWeeks = (academicYearId: string) =>
  api<SessionSchedulePlan>(
    `/academic-years/${academicYearId}/attendance-weeks`,
  );

/** A dry run. Same code path as the save, so the confirmation cannot lie. */
export const previewYearWeeks = (
  academicYearId: string,
  dto: UpdateAttendanceWeeksDto,
) =>
  api<SessionSchedulePlan>(
    `/academic-years/${academicYearId}/attendance-weeks/preview`,
    { method: 'POST', body: JSON.stringify(dto) },
  );

/** PUT: the body is the COMPLETE list of weeks off. See the DTO. */
export const saveYearWeeks = (
  academicYearId: string,
  dto: UpdateAttendanceWeeksDto,
) =>
  api<SessionSchedulePlan>(
    `/academic-years/${academicYearId}/attendance-weeks`,
    { method: 'PUT', body: JSON.stringify(dto) },
  );

/** One session — the Sunday called off after the calendar was drawn. */
export const updateSession = (sessionId: string, dto: UpdateSessionDto) =>
  api<StudySessionSummary>(`/sessions/${sessionId}`, {
    method: 'PATCH',
    body: JSON.stringify(dto),
  });

export const fetchWeeks = (academicYearId?: string | null) =>
  api<AttendanceWeekSummary[]>(
    academicYearId
      ? `/attendance/weeks?academicYearId=${encodeURIComponent(academicYearId)}`
      : '/attendance/weeks',
  );

export const fetchWeekDetail = (sessionId: string) =>
  api<AttendanceWeekDetail>(`/attendance/weeks/${sessionId}`);
