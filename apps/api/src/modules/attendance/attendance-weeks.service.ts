import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  AttendanceStatus,
  SessionType,
  SheetStatus,
  type AttendanceWeekClass,
  type AttendanceWeekDetail,
  type AttendanceWeekSummary,
} from '@benhai/shared';
import { AcademicYearsService } from '../academic-years/academic-years.service';
import { ClassScopeService } from '../access/class-scope.service';
import { ClassesService } from '../classes/classes.service';
import { SessionsService } from '../sessions/sessions.service';
import type { JwtPayload } from '../auth/jwt-payload';

/**
 * ════════════════════════════════════════════════════════════════
 *  "TUẦN NÀO ĐÃ ĐIỂM DANH RỒI?"
 * ════════════════════════════════════════════════════════════════
 *
 * The class list answers what to do NOW and deliberately has no week picker
 * (see ClassListScreen). This is the other half — the one the docs listed as
 * agreed and unbuilt — and until it existed there was no way at all to see
 * that a Sunday three weeks ago was never marked.
 *
 * That gap is not cosmetic. A sheet nobody opens auto-locks at 23:59 on the
 * following Saturday holding the all-absent default, so an unnoticed missing
 * week does not stay blank: it turns into a whole class of unexcused
 * absences, on the record, in every child's score. The only defence is being
 * able to LOOK.
 *
 * READ-ONLY, and scoped exactly like every other read: a catechist sees the
 * weeks of the classes they run, the academic board sees all of them. The
 * counts are counts WITHIN THE CALLER'S SCOPE — a catechist with two classes
 * reading "2/2 đã chốt" is being told about their own two, never the parish.
 *
 * Nothing here writes, and in particular nothing here creates a sheet. Merely
 * looking at October must not materialise thirty sheets full of absences that
 * nobody ever intended to take.
 */
@Injectable()
export class AttendanceWeeksService {
  constructor(
    private readonly scope: ClassScopeService,
    private readonly classes: ClassesService,
    private readonly sessions: SessionsService,
    private readonly years: AcademicYearsService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Every week of ONE academic year up to today, newest first.
   *
   * THE YEAR IS THE FIRST THING THIS ANSWERS, and it used to be implicit.
   * With one long-running year in the database, "the weeks" meant every
   * Sunday since the app was installed — which is what a catechist was being
   * handed. Now the year is named (defaulting to the current one) and
   * `resolveReadable` applies the visibility rule: a catechist may ask for
   * the current year and nothing else.
   *
   * FUTURE SUNDAYS ARE EXCLUDED, for the same reason the score excludes them
   * (see StudentsService.getAttendanceHistory): the calendar is drawn for the
   * whole year, and a list that opened on forty unmarked weeks still to come
   * would bury the two that actually need attention.
   */
  async listWeeks(
    user: JwtPayload,
    academicYearId?: string | null,
  ): Promise<AttendanceWeekSummary[]> {
    const year = await this.years.resolveReadable(user, academicYearId);
    const accessible = await this.scope.listAccessibleClassIds(user);
    if (Array.isArray(accessible) && accessible.length === 0) return [];

    const classIds = await this.scopedClassIds(year.id, accessible);
    if (classIds.length === 0) return [];

    const sessions = await this.dataSource
      .createQueryBuilder()
      .from('study_sessions', 's')
      .select([
        's.id AS "sessionId"',
        // to_char, not the bare column: node-postgres returns a `date` as a
        // JS Date at local midnight, which serialises back a day early.
        `to_char(s.date, 'YYYY-MM-DD') AS "date"`,
        's.session_type AS "sessionType"',
        's.title AS "title"',
        's.cancel_reason AS "cancelReason"',
        's.lock_at AS "lockAt"',
      ])
      .where('s.academic_year_id = :yearId', { yearId: year.id })
      .andWhere('s.date <= :today', { today: SessionsService.today() })
      .orderBy('s.date', 'DESC')
      .getRawMany<{
        sessionId: string;
        date: string;
        sessionType: SessionType;
        title: string | null;
        cancelReason: string | null;
        lockAt: Date;
      }>();

    if (sessions.length === 0) return [];

    const sheets = await this.dataSource
      .createQueryBuilder()
      .from('attendance_sheets', 'sh')
      .select([
        'sh.session_id AS "sessionId"',
        'sh.status AS "status"',
        'sh.submitted_at AS "submittedAt"',
      ])
      .where('sh.session_id IN (:...sessionIds)', {
        sessionIds: sessions.map((s) => s.sessionId),
      })
      .andWhere('sh.class_group_id IN (:...classIds)', { classIds })
      .getRawMany<{
        sessionId: string;
        status: SheetStatus;
        submittedAt: Date | null;
      }>();

    const bySession = new Map<
      string,
      { submitted: number; open: number }
    >();
    for (const sheet of sheets) {
      const bucket = bySession.get(sheet.sessionId) ?? { submitted: 0, open: 0 };
      /**
       * SUBMITTED IS A PERSON HAVING SUBMITTED IT, not a status word.
       *
       * A sheet auto-locks whether or not anyone touched it, so counting
       * LOCKED as done would report a week nobody marked as a week fully
       * marked — which is precisely the failure this screen exists to catch.
       */
      if (sheet.submittedAt) bucket.submitted += 1;
      else bucket.open += 1;
      bySession.set(sheet.sessionId, bucket);
    }

    const now = Date.now();
    return sessions.map((s) => {
      const bucket = bySession.get(s.sessionId) ?? { submitted: 0, open: 0 };
      return {
        sessionId: s.sessionId,
        academicYearId: year.id,
        date: s.date,
        sessionType: s.sessionType,
        title: s.title,
        cancelReason: s.cancelReason,
        lockAt: s.lockAt.toISOString(),
        pastDeadline: now > s.lockAt.getTime(),
        classCount: classIds.length,
        submittedCount: bucket.submitted,
        openCount: bucket.open,
        missingCount: Math.max(
          0,
          classIds.length - bucket.submitted - bucket.open,
        ),
      };
    });
  }

  /** One week, class by class — including the classes with no sheet at all. */
  async weekDetail(
    user: JwtPayload,
    sessionId: string,
  ): Promise<AttendanceWeekDetail> {
    const session = await this.sessions.findById(sessionId);
    /*
      The session names its own year, and the visibility rule is applied to
      THAT — not to whatever the caller asked for on the list before it. A
      catechist handed a session id from a past year is refused here even
      though the id came from somewhere that would never have shown it.
    */
    const year = await this.years.resolveReadable(
      user,
      session.academicYearId,
    );

    /**
     * The class list comes from ClassesService, the same query the class
     * picker and the roster screen use, asked for the SESSION's year. Writing
     * a second scoped class query here is how one screen ends up listing a
     * class another refuses to open.
     */
    const classes = await this.classes.listAccessible(user, year.id);
    if (classes.length === 0) {
      throw new NotFoundException(
        'Bạn không phụ trách lớp nào trong niên khóa hiện hành',
      );
    }
    const classIds = classes.map((c) => c.classGroupId);

    const sheets = await this.dataSource
      .createQueryBuilder()
      .from('attendance_sheets', 'sh')
      .select([
        'sh.id AS "sheetId"',
        'sh.class_group_id AS "classGroupId"',
        'sh.status AS "status"',
        'sh.submitted_at AS "submittedAt"',
        'sh.auto_locked AS "autoLocked"',
        'p.full_name AS "submitterFullName"',
        'p.saint_name AS "submitterSaintName"',
        'u.username AS "submitterUsername"',
      ])
      // LEFT down the submitter, as in the audit query: a deleted account
      // must not take the fact of the submission with it.
      .leftJoin('users', 'u', 'u.id = sh.submitted_by_id')
      .leftJoin('persons', 'p', 'p.id = u.person_id')
      .where('sh.session_id = :sessionId', { sessionId })
      .andWhere('sh.class_group_id IN (:...classIds)', { classIds })
      .getRawMany<{
        sheetId: string;
        classGroupId: string;
        status: SheetStatus;
        submittedAt: Date | null;
        autoLocked: boolean;
        submitterFullName: string | null;
        submitterSaintName: string | null;
        submitterUsername: string | null;
      }>();

    const counts = await this.countByStatus(sheets.map((s) => s.sheetId));
    const bySheetClass = new Map(sheets.map((s) => [s.classGroupId, s]));

    const rows: AttendanceWeekClass[] = classes.map((c) => {
      const sheet = bySheetClass.get(c.classGroupId);
      if (!sheet) {
        return {
          classGroupId: c.classGroupId,
          className: c.name,
          divisionName: c.divisionName,
          sheetId: null,
          // NULL IS NOT "EVERYONE ABSENT". No sheet was ever opened, and the
          // screen has to be able to say the two apart.
          status: null,
          submittedAt: null,
          submittedByName: null,
          autoLocked: false,
          counts: null,
        };
      }

      return {
        classGroupId: c.classGroupId,
        className: c.name,
        divisionName: c.divisionName,
        sheetId: sheet.sheetId,
        status: sheet.status,
        submittedAt: sheet.submittedAt?.toISOString() ?? null,
        submittedByName: sheet.submitterFullName
          ? `${sheet.submitterSaintName ? `${sheet.submitterSaintName} ` : ''}${sheet.submitterFullName}`
          : sheet.submitterUsername,
        autoLocked: sheet.autoLocked,
        counts: counts.get(sheet.sheetId) ?? emptyCounts(),
      };
    });

    const submitted = rows.filter((r) => r.submittedAt !== null).length;
    const open = rows.filter(
      (r) => r.sheetId !== null && r.submittedAt === null,
    ).length;

    return {
      sessionId: session.id,
      academicYearId: year.id,
      date: session.date,
      sessionType: session.sessionType,
      title: session.title,
      cancelReason: session.cancelReason,
      lockAt: session.lockAt.toISOString(),
      pastDeadline: Date.now() > session.lockAt.getTime(),
      classCount: rows.length,
      submittedCount: submitted,
      openCount: open,
      missingCount: rows.length - submitted - open,
      classes: rows,
    };
  }

  /** How each sheet was marked, in one grouped query rather than one per class. */
  private async countByStatus(
    sheetIds: string[],
  ): Promise<Map<string, Record<AttendanceStatus, number>>> {
    if (sheetIds.length === 0) return new Map();

    const rows = await this.dataSource
      .createQueryBuilder()
      .from('attendance_records', 'r')
      .select(['r.sheet_id AS "sheetId"', 'r.status AS "status"'])
      .addSelect('COUNT(*)', 'count')
      .where('r.sheet_id IN (:...sheetIds)', { sheetIds })
      .groupBy('r.sheet_id')
      .addGroupBy('r.status')
      .getRawMany<{ sheetId: string; status: AttendanceStatus; count: string }>();

    const result = new Map<string, Record<AttendanceStatus, number>>();
    for (const row of rows) {
      const bucket = result.get(row.sheetId) ?? emptyCounts();
      bucket[row.status] = Number(row.count);
      result.set(row.sheetId, bucket);
    }
    return result;
  }

  /**
   * The class ids in scope, as ids. `listAccessibleClassIds` answers 'ALL'
   * for the academic board, and 'ALL' is not something an SQL IN clause can
   * take — so it is resolved to the year's classes here, once.
   */
  private async scopedClassIds(
    academicYearId: string,
    accessible: string[] | 'ALL',
  ): Promise<string[]> {
    if (accessible !== 'ALL') return accessible;

    const rows = await this.dataSource
      .createQueryBuilder()
      .from('class_groups', 'c')
      .select('c.id', 'id')
      .where('c.academic_year_id = :academicYearId', { academicYearId })
      .getRawMany<{ id: string }>();

    return rows.map((r) => r.id);
  }
}

function emptyCounts(): Record<AttendanceStatus, number> {
  return {
    [AttendanceStatus.PRESENT]: 0,
    [AttendanceStatus.LATE]: 0,
    [AttendanceStatus.ABSENT_EXCUSED]: 0,
    [AttendanceStatus.ABSENT]: 0,
  };
}
