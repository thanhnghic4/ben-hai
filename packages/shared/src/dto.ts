import { z } from 'zod';
import {
  AttendanceMethod,
  AttendanceStatus,
  CatechistLevel,
  EnrollmentRole,
  Gender,
  PersonStatus,
  SessionType,
  UserRole,
} from './enums';

/**
 * SHARED Zod schemas: the backend validates requests with them, the
 * frontend validates forms with them. Change one place and TypeScript
 * reports the error on both sides immediately. This is what buys back
 * nearly everything you lose by splitting backend and frontend apart.
 */

/**
 * Turns one of the const-object enums into a Zod enum WITHOUT widening it to
 * `string`. The cast preserves the union, so `AttendanceMutationDto['status']`
 * is `AttendanceStatus` and not `string` — which is what lets the backend
 * assign a parsed DTO straight onto an entity column with no cast, and lets
 * an unhandled status break the build instead of the Sunday.
 */
const zEnum = <T extends Record<string, string>>(e: T) =>
  z.enum(Object.values(e) as [T[keyof T], ...T[keyof T][]]);

export const loginSchema = z.object({
  username: z.string().min(3).max(50),
  password: z.string().min(6).max(100),
});
export type LoginDto = z.infer<typeof loginSchema>;

export const createStudentSchema = z.object({
  saintName: z.string().min(1, 'Tên thánh là bắt buộc').max(100),
  fullName: z.string().min(1, 'Họ và tên là bắt buộc').max(150),
  gender: zEnum(Gender),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  status: zEnum(PersonStatus).default(PersonStatus.ACTIVE),
  generalNote: z.string().max(2000).nullish(),
  /**
   * OPTIONAL, and that is the point.
   *
   * Being on the register and sitting in a class are two different facts:
   * the person belongs to the parish, the class belongs to ONE academic
   * year. A create form that demanded a class would make it impossible to
   * add the children who turn up in August before xếp lớp — and the screen
   * that would assign them is the one that could not list them.
   *
   * Given a class, the enrolment is written into THAT CLASS'S OWN academic
   * year, not into "whichever year is current". A class id already names its
   * year; re-deriving it would be a second answer to a question the row has
   * already answered.
   */
  classGroupId: z.string().min(1).nullish(),
  parentName: z.string().max(150).nullish(),
  parentPhone: z.string().max(20).nullish(),
  parentRelation: z.string().max(50).nullish(),
  medicalNote: z.string().max(1000).nullish(),
});
export type CreateStudentDto = z.infer<typeof createStudentSchema>;

export const createCatechistSchema = z.object({
  saintName: z.string().min(1, 'Tên thánh là bắt buộc').max(100),
  fullName: z.string().min(1, 'Họ và tên là bắt buộc').max(150),
  gender: zEnum(Gender),
  level: zEnum(CatechistLevel),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày sinh phải dạng YYYY-MM-DD')
    .nullish(),
  joinedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải dạng YYYY-MM-DD')
    .nullish(),
  phone: z.string().max(20).nullish(),
  status: zEnum(PersonStatus).default(PersonStatus.ACTIVE),
  generalNote: z.string().max(2000).nullish(),
  // Nullable: admins, the parish priest and the youth-group head are not assigned to any class.
  classGroupId: z.string().nullish(),
  isPrimary: z.boolean().default(false),
});
export type CreateCatechistDto = z.infer<typeof createCatechistSchema>;

/**
 * ════════════════════════════════════════════════════════════════
 *  THE CATECHIST REGISTER
 * ════════════════════════════════════════════════════════════════
 */

/**
 * Listing catechists. Thirty rows, not a thousand — so why page it at all?
 *
 * Because the SAME cold-start problem applies (README decision #10) and,
 * more usefully, because the filters are the point: "ai chưa có lớp" and
 * "còn ai là dự trưởng" are the two questions the board actually opens this
 * screen to answer, and both are one query each rather than a scroll.
 */
export const listCatechistsQuerySchema = z.object({
  /** Matches saint name, full name, phone, or the login username. */
  q: z.string().trim().max(100).nullish(),
  level: zEnum(CatechistLevel).nullish(),
  status: zEnum(PersonStatus).nullish(),
  classGroupId: z.string().min(1).nullish(),
  /**
   * A three-way filter and NOT a boolean.
   *
   * `z.coerce.boolean()` on a query string reads "false" as true — every
   * non-empty string is truthy — so a flag written that way is a filter that
   * silently cannot be turned off. Three named values cost nothing and
   * cannot misread themselves.
   */
  assignment: z.enum(['ANY', 'ASSIGNED', 'UNASSIGNED']).default('ANY'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type ListCatechistsQuery = z.infer<typeof listCatechistsQuerySchema>;

/**
 * Editing a catechist. PARTIAL, for the same reason as updateStudentSchema:
 * the screen sends what it changed, so a form that does not render a field
 * cannot blank it.
 *
 * NOTHING ABOUT THE ACCOUNT IS IN HERE. Username, role and isActive live on
 * their own admin-only endpoint — one payload carrying both would mean the
 * academic board's edit request and the admin's role grant pass through the
 * same validator, and the only thing standing between them would be a
 * service remembering to ignore three keys.
 */
export const updateCatechistSchema = z
  .object({
    saintName: z.string().min(1, 'Tên thánh là bắt buộc').max(100),
    fullName: z.string().min(1, 'Họ và tên là bắt buộc').max(150),
    gender: zEnum(Gender),
    dateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày sinh phải dạng YYYY-MM-DD')
      .nullable(),
    status: zEnum(PersonStatus),
    generalNote: z.string().max(2000).nullable(),
    level: zEnum(CatechistLevel),
    joinedAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải dạng YYYY-MM-DD')
      .nullable(),
    phone: z.string().max(20).nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Không có thay đổi nào để lưu',
  });
export type UpdateCatechistDto = z.infer<typeof updateCatechistSchema>;

/**
 * Putting a catechist in front of a class for the CURRENT academic year.
 *
 * There is no `role` field: HUYNH_TRUONG or DU_TRUONG is a property of the
 * person (CatechistProfile.level), not of the posting, so the server derives
 * the enrolment role from the profile. Accepting it here would let one
 * request describe a du truong enrolled as a huynh truong, and the two
 * answers would then disagree on every screen that reads either one.
 *
 * `academicYearId` is absent for the same kind of reason: assignments are
 * always made in the year that is current. Backdating a posting into a
 * closed year is not a thing this screen does, and a field that allows it
 * would be exercised by accident long before it was ever needed.
 */
export const assignCatechistSchema = z.object({
  classGroupId: z.string().min(1, 'Phải chọn lớp'),
  /** Homeroom. The server clears whoever else held it on that class. */
  isPrimary: z.boolean().default(false),
  /** Defaults to today on the server — a posting starts when it is made. */
  effectiveFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải dạng YYYY-MM-DD')
    .nullish(),
});
export type AssignCatechistDto = z.infer<typeof assignCatechistSchema>;

/**
 * Ending an assignment — a DATE, never a delete.
 *
 * The row stays, because attendance sheets taken under it stay too: erasing
 * the posting would leave a term of Sundays whose class had, on the record,
 * nobody teaching it. Access stops the day the window closes (see
 * ClassScopeService), which is what "removing" someone actually has to mean.
 */
export const endAssignmentSchema = z.object({
  effectiveTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải dạng YYYY-MM-DD'),
});
export type EndAssignmentDto = z.infer<typeof endAssignmentSchema>;

/**
 * Giving a catechist a login. ADMIN ONLY.
 *
 * THE PASSWORD IS NOT IN THIS PAYLOAD — the server generates it and returns
 * it once (TempPasswordPayload). An admin typing a password into a form
 * means that password exists in a text field, in a form autofill store, and
 * in whatever the browser decided to remember; generating it server-side
 * means the only copy is the one being read aloud to its owner, who is
 * required to change it at first sign-in.
 *
 * The username shape is restricted because these are read over the phone and
 * typed on a cracked screen at 8am: lower case, digits, dot, dash,
 * underscore. `ht.an` works; `Huynh Trưởng An` does not.
 */
export const createAccountSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Tài khoản tối thiểu 3 ký tự')
    .max(50)
    .regex(/^[a-z0-9._-]+$/, 'Chỉ dùng chữ thường, số và . _ -'),
  role: zEnum(UserRole).default(UserRole.CATECHIST),
});
export type CreateAccountDto = z.infer<typeof createAccountSchema>;

/** Changing the tier of an existing login, or switching it off. ADMIN ONLY. */
export const updateAccountSchema = z
  .object({
    role: zEnum(UserRole),
    isActive: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Không có thay đổi nào để lưu',
  });
export type UpdateAccountDto = z.infer<typeof updateAccountSchema>;

export const assignEnrollmentSchema = z.object({
  personId: z.string().min(1),
  academicYearId: z.string().min(1),
  classGroupId: z.string().nullish(),
  role: zEnum(EnrollmentRole),
  isPrimary: z.boolean().default(false),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type AssignEnrollmentDto = z.infer<typeof assignEnrollmentSchema>;

/**
 * Creating a study session. ADMIN/MANAGER only.
 *
 * There is no start time here on purpose: the times come from
 * AttendanceSetting and are frozen onto the session by
 * SessionFactoryService. Letting a caller pass them would create sessions
 * whose rules disagree with the year's configuration.
 */
export const createSessionSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải dạng YYYY-MM-DD'),
  sessionType: zEnum(SessionType).default(SessionType.REGULAR),
  title: z.string().max(200).nullish(),
  cancelReason: z.string().max(300).nullish(),
});
export type CreateSessionDto = z.infer<typeof createSessionSchema>;

/**
 * ════════════════════════════════════════════════════════════════
 *  XẾP LỚP — MOVING CHILDREN BETWEEN CLASSES
 * ════════════════════════════════════════════════════════════════
 *
 * A LIST of children, not one, because the job this exists for is xếp lớp
 * đầu năm: two hundred children into eight classes in an afternoon. Moving
 * one child is the same call with a list of one, so the transfer rule below
 * has exactly one implementation.
 *
 * `effectiveFrom` IS THE WHOLE DESIGN. A transfer does not overwrite the old
 * enrolment — it CLOSES it the day before and opens a new one. Every roster
 * in this app is resolved as of the session's date (see
 * ClassScopeService.resolveClassRosterIds), so a child moved from 4A to 4B in
 * December must still appear on 4A's October sheet, and must not appear on
 * 4B's. Overwriting the row would rewrite the autumn.
 */
export const assignStudentsSchema = z.object({
  studentIds: z
    .array(z.string().min(1))
    .min(1, 'Phải chọn ít nhất một học viên')
    // Two hundred is a whole division at once, and the transaction stays a
    // size a person can be shown the result of on one screen.
    .max(200, 'Mỗi lần xếp tối đa 200 học viên'),
  classGroupId: z.string().min(1, 'Phải chọn lớp'),
  /** Defaults to today on the server. The day the move takes effect. */
  effectiveFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải dạng YYYY-MM-DD')
    .nullish(),
  reason: z.string().trim().max(300).nullish(),
});
export type AssignStudentsDto = z.infer<typeof assignStudentsSchema>;

/**
 * ════════════════════════════════════════════════════════════════
 *  "XÓA" — WHICH IS ALMOST NEVER A DELETE
 * ════════════════════════════════════════════════════════════════
 *
 * A child who leaves the parish, a huynh trưởng who steps down: their record
 * is the reason the register exists. Their attendance stays, their scores
 * stay, the sheets that name them stay. What actually has to happen is that
 * they stop appearing on this year's rosters and, for staff, stop being able
 * to sign in.
 *
 * That is `archive` — reversible, audited, and the operation the screens
 * offer by default. It is the one that answers "xóa em này" correctly.
 *
 * THE REASON IS MANDATORY. "Vì sao em X biến mất khỏi lớp tháng 11" is asked
 * every year, and an archive with no sentence attached makes it unanswerable.
 */
export const archivePersonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Phải ghi lý do')
    .max(300, 'Lý do tối đa 300 ký tự'),
  /** The day they left. Defaults to today; a leaving date is often in the past. */
  effectiveTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải dạng YYYY-MM-DD')
    .nullish(),
});
export type ArchivePersonDto = z.infer<typeof archivePersonSchema>;

/**
 * ════════════════════════════════════════════════════════════════
 *  TUẦN NGHỈ — A WEEK THAT DOES NOT COUNT, AND WHY
 * ════════════════════════════════════════════════════════════════
 *
 * Tết, a parish feast, the week of the flood. Each one carries a REASON,
 * because a week that vanishes from a child's report with no explanation is
 * the question the catechist gets asked and cannot answer.
 *
 * A skip date must be one of the weeks the year actually has. Silently
 * accepting a Tuesday would let an admin turn a week off, see it accepted,
 * and find the week still counting in March.
 */
export const scheduleSkipSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải dạng YYYY-MM-DD'),
  reason: z
    .string()
    .trim()
    .min(1, 'Tuần nghỉ phải ghi lý do')
    .max(300, 'Lý do tối đa 300 ký tự'),
});
export type ScheduleSkipDto = z.infer<typeof scheduleSkipSchema>;

/**
 * 0 = Sunday … 6 = Saturday, from a YYYY-MM-DD string.
 *
 * Parsed as UTC on purpose. `new Date('2026-09-06')` is already UTC midnight,
 * but `new Date('2026-09-06T00:00:00')` is local — and this file runs in both
 * a browser in Vietnam and a server that might be anywhere. The weekday of a
 * calendar date must not depend on where the machine is standing.
 */
export function isoWeekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/**
 * ════════════════════════════════════════════════════════════════
 *  CREATING AN ACADEMIC YEAR — WITH ITS WEEKS, IN ONE ACT
 * ════════════════════════════════════════════════════════════════
 *
 * A niên khóa used to be a name and two rough dates, and its calendar was
 * built afterwards on a different screen. Two screens, two visits, and
 * whatever happened in between: a year with no weeks in it looks perfectly
 * healthy in a list, right up to the Sunday morning when the whole parish is
 * told there is no session.
 *
 * So the year IS its weeks. Creating one states:
 *
 *   `startDate` — TUẦN BẮT ĐẦU, an actual date of an actual first week.
 *   `endDate`   — TUẦN KẾT THÚC, on the same weekday. Both are stated ONCE
 *                 and are never editable afterwards: they are the shape of
 *                 the year, and moving them once classes have been marking
 *                 attendance would add or remove weeks from the denominator
 *                 of every child's score without anyone asking for it.
 *   `skips`     — the weeks off known today. The ONE part that stays
 *                 editable for as long as the year is open, because Tết is
 *                 known in June and a flood is not.
 *
 * The weekday is NOT a field. It is whatever `startDate` falls on, which is
 * the only answer that cannot disagree with itself: a form offering both
 * "tuần bắt đầu 06/09" and "học vào thứ Bảy" is a form with two ways to say
 * the same thing and one of them wrong.
 *
 * The name is free text and not derived from the dates: the parish writes
 * "2025-2026", and a year that runs from Advent or restarts after a flood is
 * still whatever they call it. Uniqueness is the database's job — two years
 * with the same name is a data-entry mistake nobody would ever untangle.
 */
export const createAcademicYearSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(4, 'Tên niên khóa quá ngắn — ví dụ: 2026-2027')
      .max(20),
    /** Tuần bắt đầu — the date of the first week, not a rough "September". */
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải dạng YYYY-MM-DD'),
    /** Tuần kết thúc — the date of the last week, on the same weekday. */
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải dạng YYYY-MM-DD'),
    skips: z.array(scheduleSkipSchema).max(80).default([]),
  })
  .refine((v) => v.startDate <= v.endDate, {
    message: 'Tuần bắt đầu phải trước tuần kết thúc',
    path: ['endDate'],
  })
  /*
    Same weekday at both ends. Without this the range silently means
    something else than it reads: a year "from Sunday 06/09 to Wednesday
    24/06" ends on the last SUNDAY before the 24th, and the admin is left
    looking at an end date the calendar does not contain.
  */
  .refine((v) => isoWeekday(v.startDate) === isoWeekday(v.endDate), {
    message: 'Tuần kết thúc phải rơi vào cùng thứ với tuần bắt đầu',
    path: ['endDate'],
  })
  .refine((v) => new Set(v.skips.map((s) => s.date)).size === v.skips.length, {
    message: 'Một tuần nghỉ chỉ được khai báo một lần',
    path: ['skips'],
  })
  .refine(
    (v) =>
      v.skips.every(
        (s) =>
          s.date >= v.startDate &&
          s.date <= v.endDate &&
          isoWeekday(s.date) === isoWeekday(v.startDate),
      ),
    { message: 'Tuần nghỉ phải là một tuần có trong niên khóa', path: ['skips'] },
  );
export type CreateAcademicYearDto = z.infer<typeof createAcademicYearSchema>;

/**
 * Editing one — THE NAME, and nothing else.
 *
 * It used to carry the dates too. It cannot any more: `startDate` and
 * `endDate` are now the first and last WEEKS of the year, every one of which
 * exists as a row that classes mark attendance against. Editing them from
 * here would mean either orphaning weeks or inventing them, silently, inside
 * a request whose visible subject is a name.
 *
 * The two things that DO change about a running year each have their own
 * route, for the same reason: `PUT .../attendance-weeks` for the weeks off,
 * `POST .../current` for the switch that moves every screen in the parish.
 * Neither may ride along inside an edit of the name.
 */
export const updateAcademicYearSchema = z.object({
  name: z
    .string()
    .trim()
    .min(4, 'Tên niên khóa quá ngắn — ví dụ: 2026-2027')
    .max(20),
});
export type UpdateAcademicYearDto = z.infer<typeof updateAcademicYearSchema>;

/**
 * ════════════════════════════════════════════════════════════════
 *  THE WEEKS OFF, RESTATED IN FULL — ADMIN ONLY
 * ════════════════════════════════════════════════════════════════
 *
 * The whole list every time, not "add this one". A week is off exactly when
 * it appears here, so removing a date from the list is how a break gets
 * called back on — and a PATCH-shaped API with `add` and `remove` would need
 * both operations to be got right on a screen where getting it wrong changes
 * a thousand children's scores.
 *
 * The dates are checked against THE YEAR'S OWN weeks on the server. Nothing
 * here can move the year's start, its end or its weekday; those were settled
 * when the year was created.
 */
export const updateAttendanceWeeksSchema = z.object({
  skips: z.array(scheduleSkipSchema).max(80).default([]),
});
export type UpdateAttendanceWeeksDto = z.infer<typeof updateAttendanceWeeksSchema>;

/**
 * ════════════════════════════════════════════════════════════════
 *  ĐÓNG NIÊN KHÓA — THE REGISTER GOES INTO THE ARCHIVE
 * ════════════════════════════════════════════════════════════════
 *
 * The end of a year is a real event and it needs a real act. Closing one
 * locks every sheet still open in it, freezes its calendar, and stops all
 * attendance writing — including the admin override, which is the only one
 * that could still reach in. What is left is a complete, readable register
 * that no longer changes.
 *
 * REOPENING EXISTS, and takes a reason. Closing is the most final thing an
 * admin can do here, it is one tap, and a parish that closes June's year in
 * May with one class's sheets still unsubmitted must not have to open a
 * database console on a Sunday. The reason goes into the audit trail, which
 * is what keeps "we reopened last year" a thing somebody has to justify.
 */
/**
 * ════════════════════════════════════════════════════════════════
 *  TẠO LỚP — ADMIN ONLY
 * ════════════════════════════════════════════════════════════════
 *
 * A class belongs to ONE academic year and the year is named explicitly, not
 * inferred from `is_current`. September's classes are built in August, BEFORE
 * the new year becomes current; a create that quietly used "whichever year is
 * running" would put every one of them in the year that is finishing.
 *
 * `divisionId` is required and comes from the ngành table rather than being
 * typed, because the division is what orders the whole list — a class filed
 * under a free-text "Thieu Nhi" would sort itself into a ngành of its own.
 *
 * Uniqueness of (year, name) is the database's job. Two classes called
 * "Thiếu Nhi 1" in one year is not a thing anybody can untangle afterwards:
 * every roster, sheet and score would be split between them.
 */
export const createClassSchema = z.object({
  academicYearId: z.string().min(1, 'Phải chọn niên khóa'),
  divisionId: z.string().min(1, 'Phải chọn ngành'),
  name: z
    .string()
    .trim()
    .min(1, 'Phải đặt tên lớp')
    .max(100, 'Tên lớp tối đa 100 ký tự'),
  /**
   * Where it sits inside its ngành. Optional: left out, the server puts the
   * class at the end, which is what "thêm một lớp nữa" means every time.
   */
  displayOrder: z.number().int().min(0).max(999).nullish(),
});
export type CreateClassDto = z.infer<typeof createClassSchema>;

/**
 * Editing one. The YEAR IS NOT HERE and never will be: moving a class between
 * years would carry its enrolments, its sheets and its scores into a year
 * they did not happen in. A class in the wrong year is created again in the
 * right one.
 */
export const updateClassSchema = z.object({
  divisionId: z.string().min(1, 'Phải chọn ngành'),
  name: z
    .string()
    .trim()
    .min(1, 'Phải đặt tên lớp')
    .max(100, 'Tên lớp tối đa 100 ký tự'),
  displayOrder: z.number().int().min(0).max(999).nullish(),
});
export type UpdateClassDto = z.infer<typeof updateClassSchema>;

export const reopenAcademicYearSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Phải ghi lý do mở lại niên khóa')
    .max(300, 'Lý do tối đa 300 ký tự'),
});
export type ReopenAcademicYearDto = z.infer<typeof reopenAcademicYearSchema>;

/**
 * Editing ONE session after the fact. ADMIN only, and audited.
 *
 * This is the escape hatch the calendar screen cannot cover: the Sunday
 * cancelled at nine on Saturday night because of a funeral. Turning a session
 * off is not a deletion — the sheets stay, they simply stop counting — which
 * is why `cancelReason` is required whenever the type becomes CANCELLED.
 */
export const updateSessionSchema = z
  .object({
    sessionType: zEnum(SessionType),
    title: z.string().max(200).nullish(),
    cancelReason: z.string().trim().max(300).nullish(),
  })
  .refine(
    (v) =>
      v.sessionType !== SessionType.CANCELLED ||
      (v.cancelReason != null && v.cancelReason.length > 0),
    { message: 'Buổi nghỉ phải ghi lý do', path: ['cancelReason'] },
  );
export type UpdateSessionDto = z.infer<typeof updateSessionSchema>;

/**
 * Opening the attendance sheet for one class in one session.
 *
 * sessionId is optional: with it omitted the server picks the session for
 * today, which is what the app does every Sunday. Passing it explicitly is
 * for the manager fixing last week's sheet.
 */
export const openSheetSchema = z.object({
  classGroupId: z.string().min(1, 'Phải chọn lớp'),
  sessionId: z.string().nullish(),
});
export type OpenSheetDto = z.infer<typeof openSheetSchema>;

/**
 * A single attendance edit made OFFLINE on a phone.
 * clientUpdatedAt drives the merge when two catechists take attendance for
 * the same class: on a conflict over the same student, the newer record wins.
 */
export const attendanceMutationSchema = z.object({
  studentId: z.string().min(1),
  status: zEnum(AttendanceStatus),
  method: zEnum(AttendanceMethod).nullish(),
  deviceCheckInAt: z.string().datetime().nullish(),
  clockOffsetMs: z.number().int().nullish(),
  /**
   * There is NO lateReason, and no flag arguing with a clock. The status IS
   * the catechist's judgement — see AttendanceStatus. This `note` is what
   * happened that day ("về sớm vì sốt"); the teacher's assessment of the
   * child lives on the enrolment, one per academic year.
   */
  note: z.string().max(1000).nullish(),
  clientUpdatedAt: z.string().datetime(),
});
export type AttendanceMutationDto = z.infer<typeof attendanceMutationSchema>;

/** Push the whole offline queue up in a SINGLE request. */
export const syncAttendanceSchema = z.object({
  sheetId: z.string().min(1),
  mutations: z.array(attendanceMutationSchema).max(200),
});
export type SyncAttendanceDto = z.infer<typeof syncAttendanceSchema>;

export const submitSheetSchema = z.object({
  sheetId: z.string().min(1),
});
export type SubmitSheetDto = z.infer<typeof submitSheetSchema>;

/**
 * Editing a SUBMITTED or LOCKED attendance sheet.
 *
 * THE REASON IS OPTIONAL; THE AUDIT ENTRY IS NOT.
 *
 * It used to be mandatory, and the sentence people typed to get past it was
 * "sửa" — a required field answered under duress is not a record of anything.
 * What actually answers "ai sửa điểm danh của con tôi?" is written whether or
 * not anybody types: WHO, WHEN, from WHICH status to which, on which session.
 * That row is still written on every single override (see applyOverride), and
 * it is now readable by the whole team — the catechist of the class included
 * — rather than only by whoever has database access.
 *
 * So the box stays, for the times when the change genuinely needs a sentence
 * ("phụ huynh xác nhận em đi lễ ở nhà thờ khác"), and an empty one no longer
 * blocks a correction somebody is standing there waiting to make.
 */
export const overrideAttendanceSchema = attendanceMutationSchema.extend({
  reason: z.string().trim().max(500).nullish(),
});
export type OverrideAttendanceDto = z.infer<typeof overrideAttendanceSchema>;

/** Reading a parent phone number outside your own class (the "break glass" path). */
export const revealContactSchema = z.object({
  reason: z.string().min(5, 'Phải nhập lý do').max(300),
});
export type RevealContactDto = z.infer<typeof revealContactSchema>;

/**
 * ════════════════════════════════════════════════════════════════
 *  THE STUDENT ROSTER AND PROFILE
 * ════════════════════════════════════════════════════════════════
 */

/**
 * Listing students. Every field is optional and the page size is CAPPED:
 * about a thousand children are enrolled at once, and an uncapped pageSize
 * turns one careless request into a thousand-row join over four tables on a
 * database that is allowed to fall asleep (README decision #10).
 *
 * classGroupId omitted means "every class I am allowed to see" — for a
 * catechist that is their own classes, which is why the omission is safe to
 * offer at all. The filtering happens in SQL, never after serialising.
 */
export const listStudentsQuerySchema = z.object({
  classGroupId: z.string().min(1).nullish(),
  /** Matches saint name, full name, or the code printed on the QR card. */
  q: z.string().trim().max(100).nullish(),
  /**
   * "Ai chưa có lớp" — the question xếp lớp starts from.
   *
   * Three named values and not a boolean, for the reason on
   * listCatechistsQuerySchema: `z.coerce.boolean()` on a query string reads
   * "false" as true, so a flag written that way cannot be turned off.
   *
   * Only meaningful for a caller who sees the whole parish. A catechist's
   * list is the children in their classes, and a child with no class is in
   * none of them.
   */
  assignment: z.enum(['ANY', 'ASSIGNED', 'UNASSIGNED']).default('ANY'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type ListStudentsQuery = z.infer<typeof listStudentsQuerySchema>;

/**
 * Editing a child's own details. ADMIN/MANAGER only, and every call is
 * written to AuditLog.
 *
 * PARTIAL on purpose: the profile screen sends the fields it edited and
 * nothing else. A full-object PUT would mean a screen that renders eleven
 * fields but only knows how to fill nine quietly blanking the other two —
 * and `generalNote` disappearing is exactly the kind of loss nobody
 * attributes to the form that caused it.
 */
const sacramentDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải dạng YYYY-MM-DD')
  .nullable();

export const updateStudentSchema = z
  .object({
    saintName: z.string().min(1, 'Tên thánh là bắt buộc').max(100),
    fullName: z.string().min(1, 'Họ và tên là bắt buộc').max(150),
    gender: zEnum(Gender),
    dateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày sinh phải dạng YYYY-MM-DD')
      .nullable(),
    status: zEnum(PersonStatus),
    generalNote: z.string().max(2000).nullable(),
    parentName: z.string().max(150).nullable(),
    parentRelation: z.string().max(50).nullable(),
    parentPhone: z.string().max(20).nullable(),
    altParentPhone: z.string().max(20).nullable(),
    medicalNote: z.string().max(1000).nullable(),
    /**
     * The three sacrament dates, sent with the rest of the personal details
     * because that is where they are READ — one card on screen, one form to
     * edit it, one request, one AuditLog entry. Splitting them into their own
     * endpoint would mean a form that saves in two halves, and half-saves are
     * how a record ends up disagreeing with itself.
     *
     * Each key is optional (leave it alone) and nullable (clear it). They
     * land on the Sacrament table, which keeps place/minister/registerNo
     * untouched — see StudentsService.update.
     */
    sacraments: z
      .object({
        BAPTISM: sacramentDate,
        FIRST_COMMUNION: sacramentDate,
        CONFIRMATION: sacramentDate,
      })
      .partial(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Không có thay đổi nào để lưu',
  });
export type UpdateStudentDto = z.infer<typeof updateStudentSchema>;

/**
 * Rewriting ONE child's attendance for ONE session, from the profile screen.
 *
 * Deliberately the same shape as overrideAttendanceSchema — an optional
 * reason and a MANDATORY AuditLog entry — even though the sheet may still be
 * OPEN.
 * Reaching into a class's sheet from outside the attendance screen is an
 * administrative act whichever state the sheet is in, and a trail that
 * exists only for locked sheets is a trail with a hole in it exactly where
 * someone would use it.
 */
export const editStudentAttendanceSchema = z.object({
  status: zEnum(AttendanceStatus),
  /**
   * The STATUS and the audit reason, and nothing else.
   *
   * The reason here is not about the child at all — it is why an
   * administrator reached into a class's sheet from outside, and it goes to
   * the AuditLog. The day's note stays with whoever was in the room.
   *
   * OPTIONAL, like the one on overrideAttendanceSchema and for the same
   * reason. The two must move together: one correction reached from two
   * screens cannot ask for two different things.
   */
  reason: z.string().trim().max(500).nullish(),
});
export type EditStudentAttendanceDto = z.infer<typeof editStudentAttendanceSchema>;

/**
 * The teacher's assessment of one child for one ACADEMIC YEAR.
 *
 * Per year, not per Sunday. A note attached to a session is only ever
 * written by someone who happened to be looking at that session, and almost
 * nobody is: the thing a catechist actually wants to record is "how did this
 * child do this year", and thirty-odd session notes is not that. It lives on
 * Enrollment.noteForYear, which is already scoped to the year by its key.
 */
export const updateYearNoteSchema = z.object({
  noteForYear: z.string().max(2000).nullable(),
  /**
   * THE TICK BOX THAT PUBLISHES THIS NOTE TO THE PARENT PORTAL.
   *
   * Per note, and defaulting to false in the column, because the choice is
   * per note in real life: "cháu tiến bộ rõ ở học kỳ hai" is written to be
   * read at home, and "hay nói chuyện, đã nhắc ba lần" is written for
   * whoever teaches this child next year. One switch for the whole feature
   * would force the parish to pick which of those two it never writes again.
   *
   * NOT nullable and NOT optional: sent on every save, so the flag cannot
   * survive a rewrite of the text it belongs to. A note edited from
   * encouraging to blunt while an old `true` sat untouched underneath is the
   * one failure this field exists to prevent.
   */
  noteForYearPublic: z.boolean(),
});
export type UpdateYearNoteDto = z.infer<typeof updateYearNoteSchema>;

/**
 * ════════════════════════════════════════════════════════════════
 *  THE PARENT'S CODE, TRADED FOR A SESSION
 * ════════════════════════════════════════════════════════════════
 *
 * The one thing an anonymous caller may post. The code arrives in the URL of
 * the QR slip (`/ph/<code>`); the page immediately spends it here and strips
 * it out of the address bar, so what the parent can then copy into a Zalo
 * group is a URL with no credential in it.
 *
 * Length is checked, but never the ALPHABET: a code that fails the shape
 * test and a code that simply does not exist must come back identically, and
 * the cheapest way to guarantee that is to let almost everything through to
 * the same lookup and the same 404. See ParentController.
 */
export const parentSessionSchema = z.object({
  code: z.string().min(8).max(64),
});
export type ParentSessionDto = z.infer<typeof parentSessionSchema>;
