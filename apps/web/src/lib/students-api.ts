import type {
  ArchivePersonDto,
  AssignStudentsDto,
  AssignStudentsResponse,
  AttendanceSyncItemResult,
  CreateStudentDto,
  EditStudentAttendanceDto,
  MyClassSummary,
  StudentAttendanceHistory,
  StudentContactPayload,
  StudentListResponse,
  StudentProfilePayload,
  RemovePersonResult,
  StudentYearRow,
  UpdateStudentDto,
  UpdateYearNoteDto,
} from '@benhai/shared';
import { api } from './api';

/**
 * The roster and profile screens. NOTHING here is cached in IndexedDB.
 *
 * That is a deliberate split from attendance-api.ts. Attendance has to work
 * in a churchyard with no signal, so it is downloaded in advance and lives on
 * the phone. Looking a child up is a desk job done on WiFi — and caching it
 * would put parent names and the whole parish roster on thirty phones to
 * solve a problem nobody has.
 */

export const fetchClasses = () => api<MyClassSummary[]>('/classes');

export interface StudentQuery {
  classGroupId?: string | null;
  q?: string | null;
  /** 'UNASSIGNED' is "ai chưa có lớp" — only meaningful for the whole-parish list. */
  assignment?: 'ANY' | 'ASSIGNED' | 'UNASSIGNED';
  page?: number;
  pageSize?: number;
}

export function fetchStudents(query: StudentQuery): Promise<StudentListResponse> {
  const params = new URLSearchParams();
  if (query.classGroupId) params.set('classGroupId', query.classGroupId);
  if (query.q) params.set('q', query.q);
  if (query.assignment && query.assignment !== 'ANY') {
    params.set('assignment', query.assignment);
  }
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  return api<StudentListResponse>(`/students?${params.toString()}`);
}

/**
 * ════════════════════════════════════════════════════════════════
 *  THE REGISTER — ADMIN ONLY, AND THE SERVER SAYS SO
 * ════════════════════════════════════════════════════════════════
 *
 * Every screen that offers these reads `canManageRoster` off the payload it
 * already has. Not the role: the client deciding "is this an admin?" from a
 * string of its own is the same question answered twice, and the screen's
 * answer is the one nobody tests. The API refuses anybody else regardless.
 */
export const createStudent = (dto: CreateStudentDto) =>
  api<{ personId: string }>('/students', {
    method: 'POST',
    body: JSON.stringify(dto),
  });

/**
 * XẾP LỚP — a list of children into one class, from one date.
 *
 * One call for one child and for two hundred. Moving a single child from
 * their profile passes a list of one, so the close-the-old-window,
 * open-the-new-one rule has exactly one implementation, on the server.
 */
export const assignStudents = (dto: AssignStudentsDto) =>
  api<AssignStudentsResponse>('/students/assign', {
    method: 'POST',
    body: JSON.stringify(dto),
  });

/**
 * "Cho nghỉ học" — what the screens mean by xóa.
 *
 * Closes the enrolments on a date and marks the child inactive. Their
 * attendance, scores and notes are untouched, which is exactly why this is
 * reversible and why it is the operation offered first.
 */
export const archiveStudent = (personId: string, dto: ArchivePersonDto) =>
  api<RemovePersonResult>(`/students/${personId}/archive`, {
    method: 'POST',
    body: JSON.stringify(dto),
  });

export const restoreStudent = (personId: string) =>
  api<RemovePersonResult>(`/students/${personId}/restore`, { method: 'POST' });

/**
 * The real delete. The SERVER refuses it the moment anything has been
 * recorded against the child and says what — so the screen never has to guess
 * whether it is safe, and never has to ask a question it cannot answer.
 */
export const deleteStudent = (personId: string) =>
  api<RemovePersonResult>(`/students/${personId}`, { method: 'DELETE' });

export const fetchStudent = (personId: string) =>
  api<StudentProfilePayload>(`/students/${personId}`);

export const fetchStudentAttendance = (
  personId: string,
  academicYearId?: string | null,
) =>
  api<StudentAttendanceHistory>(
    `/students/${personId}/attendance${
      academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : ''
    }`,
  );

export const updateStudent = (personId: string, dto: UpdateStudentDto) =>
  api<StudentProfilePayload>(`/students/${personId}`, {
    method: 'PATCH',
    body: JSON.stringify(dto),
  });

/** The teacher's assessment for one academic year. ADMIN/MANAGER only. */
export const updateYearNote = (
  personId: string,
  enrollmentId: string,
  dto: UpdateYearNoteDto,
) =>
  api<StudentYearRow[]>(`/students/${personId}/years/${enrollmentId}`, {
    method: 'PATCH',
    body: JSON.stringify(dto),
  });

/**
 * A fresh parent lookup code, invalidating the slip already sent home.
 *
 * POST because it writes, and the response is the ONLY time the new code is
 * returned by a mutation — the profile query is invalidated straight after,
 * so the screen re-reads it through the normal payload rather than holding a
 * credential in a mutation result nobody clears.
 */
export const rotateParentCode = (personId: string) =>
  api<{ parentCode: string }>(`/students/${personId}/parent-code/rotate`, {
    method: 'POST',
  });

/**
 * Rewrite one Sunday for one child. Addressed by session, never by sheet —
 * the server works out which class the child was in that week and opens the
 * sheet if nobody ever did.
 */
export const editStudentAttendance = (
  sessionId: string,
  studentId: string,
  dto: EditStudentAttendanceDto,
) =>
  api<AttendanceSyncItemResult>(
    `/attendance/sessions/${sessionId}/students/${studentId}`,
    { method: 'POST', body: JSON.stringify(dto) },
  );

/**
 * The parent phone. POST, because every call writes a row to
 * SensitiveAccessLog — `reason` set means this is a break-glass read by
 * someone who does not run the child's class, and the server records it as
 * such. See StudentProfile.
 */
export const readContact = (personId: string, reason?: string | null) =>
  reason
    ? api<StudentContactPayload>(`/students/${personId}/contact/reveal`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      })
    : api<StudentContactPayload>(`/students/${personId}/contact`, {
        method: 'POST',
      });
