import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource, Repository } from 'typeorm';
import {
  AttendanceStatus,
  DEFAULT_SCALE_TO,
  DEFAULT_SCORING_POINTS,
  EnrollmentRole,
  EnrollmentStatus,
  SessionType,
  calculateAttendanceScore,
  selectScorableSessions,
  type Gender,
  type ParentAttendanceRow,
  type ParentExamRow,
  type ParentPortalPayload,
  type ParentYearRow,
  type Term,
} from '@benhai/shared';
import { AcademicYear } from '../../entities/academic-year.entity';
import { Person } from '../../entities/person.entity';
import { ScoringConfig } from '../../entities/scoring-config.entity';
import { SessionsService } from '../sessions/sessions.service';
import {
  PARENT_SESSION_TTL,
  codeFingerprint,
  parentSecret,
  type ParentSession,
} from './parent-session';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE ONLY SERVICE IN THIS APP WITH NO SIGNED-IN CALLER
 * ════════════════════════════════════════════════════════════════
 *
 * Every other read path starts with ClassScopeService deciding what this
 * catechist may see. Here there is nobody to ask about: the caller is a
 * parent holding a printed code, and the scope is one child, fixed at the
 * moment the code was exchanged.
 *
 * That inverts where the safety comes from. Elsewhere it is the WHERE clause;
 * here it is the SELECT list. Every query below names its columns one at a
 * time, and none of them names parent_phone, medical_note, general_note or
 * anything from the notes table. `SELECT *` must never appear in this file —
 * it would turn the next column somebody adds to persons into a public one,
 * with no code change and no review.
 */
@Injectable()
export class ParentService {
  constructor(
    @InjectRepository(Person) private readonly persons: Repository<Person>,
    @InjectRepository(AcademicYear)
    private readonly years: Repository<AcademicYear>,
    @InjectRepository(ScoringConfig)
    private readonly scoringConfigs: Repository<ScoringConfig>,
    private readonly dataSource: DataSource,
    private readonly sessions: SessionsService,
    private readonly jwt: JwtService,
  ) {}

  // ───────────────────────────────────────────────────────────────
  //  TRADING THE PRINTED CODE FOR A COOKIE
  // ───────────────────────────────────────────────────────────────

  /**
   * The code is spent ONCE, here, and the browser holds a cookie afterwards.
   *
   * Not because the code wears out — it stays valid until rotated — but so
   * that the credential leaves the address bar. The realistic leak for a
   * page like this is not an attacker guessing 95 bits; it is a parent
   * copying the URL out of the address bar into a class Zalo group. After
   * this exchange the page rewrites its own URL to `/ph` and there is
   * nothing in it to copy.
   */
  async openSession(code: string): Promise<string> {
    const person = await this.persons.findOne({
      where: { parentCode: code },
      select: { id: true },
    });

    /**
     * ONE error for every failure, and no timing tell worth chasing.
     *
     * A code that never existed, a code rotated last week, and a code
     * belonging to a catechist all produce this same 404. The check below is
     * why the third case exists at all: persons holds catechists too, and a
     * row with no STUDENT enrolment has no portal to open.
     */
    const enrolled =
      person &&
      (await this.dataSource
        .createQueryBuilder()
        .from('enrollments', 'e')
        .select('1')
        .where('e.person_id = :personId', { personId: person.id })
        .andWhere('e.role = :role', { role: EnrollmentRole.STUDENT })
        .limit(1)
        .getRawOne());

    if (!person || !enrolled) {
      throw new NotFoundException('Mã không đúng. Xin kiểm tra lại phiếu.');
    }

    const payload: ParentSession = {
      sub: person.id,
      typ: 'parent',
      // Binds this session to the code that opened it, so rotating the code
      // revokes it. See codeFingerprint().
      cf: codeFingerprint(code),
    };
    return this.jwt.signAsync(payload, {
      secret: parentSecret(),
      expiresIn: PARENT_SESSION_TTL,
    });
  }

  // ───────────────────────────────────────────────────────────────
  //  THE PAGE ITSELF
  // ───────────────────────────────────────────────────────────────

  async portal(
    session: ParentSession,
    academicYearId: string | null,
  ): Promise<ParentPortalPayload> {
    const personId = session.sub;

    /**
     * ENTITLEMENT IS RE-DERIVED HERE, ON EVERY REQUEST, NOT READ OFF THE
     * TOKEN. The cookie says which child and which code; the database says
     * whether that code is still the child's. Rotating parentCode therefore
     * revokes every session opened with the old one at its next call, which
     * is the whole point of offering rotation at all.
     *
     * Loaded FIRST, before any of the child's data is assembled — a check
     * that ran after the queries would still be correct and would still have
     * read a record this caller is no longer entitled to.
     */
    const person = await this.persons.findOne({
      where: { id: personId },
      // Named one at a time — the point of this whole file. Adding a column
      // to Person must not be able to publish it by accident.
      select: {
        saintName: true,
        fullName: true,
        gender: true,
        parentCode: true,
      },
    });

    if (
      !person?.parentCode ||
      codeFingerprint(person.parentCode) !== session.cf
    ) {
      // 401, not 404: the child exists, this session no longer speaks for
      // them. The portal reacts by asking for the code again, which is
      // exactly what a parent holding a freshly reissued slip should see.
      throw new UnauthorizedException('Mã đã được cấp lại, xin nhập mã mới');
    }

    const years = await this.loadYears(personId);
    if (years.length === 0) {
      // Reachable when a cookie outlives the enrolment it was minted for —
      // the child left the parish and their rows were removed. The cookie is
      // still cryptographically fine, which is exactly why entitlement is
      // re-derived from the database on every request instead of read off
      // the token.
      throw new NotFoundException('Không tìm thấy hồ sơ học viên');
    }

    const selected =
      (academicYearId
        ? years.find((y) => y.academicYearId === academicYearId)
        : null) ??
      years.find((y) => y.isCurrent) ??
      years[0];

    const { rows, score } = await this.attendanceFor(
      personId,
      selected.academicYearId,
    );

    return {
      child: {
        saintName: person.saintName,
        fullName: person.fullName,
        gender: person.gender as Gender,
        className: selected.className,
        divisionName: selected.divisionName,
        academicYearId: selected.academicYearId,
        academicYearName: selected.academicYearName,
      },
      rows,
      score,
      years: years.map((y) => ({
        academicYearId: y.academicYearId,
        academicYearName: y.academicYearName,
        className: y.className,
        isCurrent: y.isCurrent,
        // THE TICK BOX, APPLIED. Unpublished notes are replaced by null here
        // and not filtered in the UI: a payload the browser never receives
        // cannot be read out of the network tab by a curious teenager.
        noteForYear: y.noteForYearPublic ? y.noteForYear : null,
        exams: y.exams,
      })),
    };
  }

  /**
   * Every year this child has been enrolled as a STUDENT, newest first,
   * each with its exam rows already attached.
   *
   * Two queries and a join in memory rather than one query with a join:
   * exam_scores hangs off the enrolment, so the SQL join would repeat every
   * year row once per term and the mapping back would be longer than this.
   */
  private async loadYears(personId: string) {
    const rows = await this.dataSource
      .createQueryBuilder()
      .from('enrollments', 'e')
      .innerJoin('academic_years', 'y', 'y.id = e.academic_year_id')
      .leftJoin('class_groups', 'c', 'c.id = e.class_group_id')
      .leftJoin('divisions', 'd', 'd.id = c.division_id')
      .select([
        'e.id AS "enrollmentId"',
        'y.id AS "academicYearId"',
        'y.name AS "academicYearName"',
        'c.name AS "className"',
        'd.name AS "divisionName"',
        'y.is_current AS "isCurrent"',
        'e.note_for_year AS "noteForYear"',
        'e.note_for_year_public AS "noteForYearPublic"',
      ])
      .where('e.person_id = :personId', { personId })
      .andWhere('e.role = :role', { role: EnrollmentRole.STUDENT })
      .orderBy('y.start_date', 'DESC')
      .getRawMany<{
        enrollmentId: string;
        academicYearId: string;
        academicYearName: string;
        className: string | null;
        divisionName: string | null;
        isCurrent: boolean;
        noteForYear: string | null;
        noteForYearPublic: boolean;
      }>();

    if (rows.length === 0) return [];

    const exams = await this.dataSource
      .createQueryBuilder()
      .from('exam_scores', 'x')
      .select([
        'x.enrollment_id AS "enrollmentId"',
        'x.term AS "term"',
        'x.score AS "score"',
        'x.note AS "note"',
        'x.note_public AS "notePublic"',
      ])
      .where('x.enrollment_id IN (:...ids)', {
        ids: rows.map((r) => r.enrollmentId),
      })
      .orderBy('x.term', 'ASC')
      .getRawMany<{
        enrollmentId: string;
        term: Term;
        score: number;
        note: string | null;
        notePublic: boolean;
      }>();

    const byEnrolment = new Map<string, ParentExamRow[]>();
    for (const x of exams) {
      const list = byEnrolment.get(x.enrollmentId) ?? [];
      list.push({
        term: x.term,
        score: x.score,
        note: x.notePublic ? x.note : null,
      });
      byEnrolment.set(x.enrollmentId, list);
    }

    return rows.map((r) => ({
      ...r,
      exams: byEnrolment.get(r.enrollmentId) ?? [],
    }));
  }

  /**
   * One year of Sundays for this child, and the score that follows from them.
   *
   * Built from the SESSION CALENDAR, not from the attendance records, for the
   * reason spelled out in StudentsService: a week nobody took attendance for
   * has no record, and a list built from records would silently omit it. On
   * the parent's page that omission would be worse than anywhere else — the
   * score counts that Sunday as an absence, so a parent would be looking at a
   * number they cannot reconcile with the list underneath it.
   */
  private async attendanceFor(personId: string, academicYearId: string) {
    const year = await this.years.findOne({ where: { id: academicYearId } });
    if (!year) throw new NotFoundException('Không tìm thấy niên khóa');

    const enrolment = await this.dataSource
      .createQueryBuilder()
      .from('enrollments', 'e')
      .select([
        'e.effective_from::text AS "effectiveFrom"',
        'e.effective_to::text AS "effectiveTo"',
      ])
      .where('e.person_id = :personId', { personId })
      .andWhere('e.academic_year_id = :yearId', { yearId: academicYearId })
      .andWhere('e.role = :role', { role: EnrollmentRole.STUDENT })
      .andWhere('e.status = :status', { status: EnrollmentStatus.ENROLLED })
      .getRawOne<{ effectiveFrom: string; effectiveTo: string | null }>();

    const sessions = await this.dataSource
      .createQueryBuilder()
      .from('study_sessions', 's')
      .select([
        's.id AS "sessionId"',
        's.date::text AS "date"',
        's.session_type AS "sessionType"',
        's.title AS "title"',
      ])
      .where('s.academic_year_id = :yearId', { yearId: academicYearId })
      // Sundays that have not happened yet are not absences. Same filter, and
      // the same reasoning, as the catechist's version of this screen.
      .andWhere('s.date <= :today', { today: SessionsService.today() })
      .orderBy('s.date', 'DESC')
      .getRawMany<{
        sessionId: string;
        date: string;
        sessionType: SessionType;
        title: string | null;
      }>();

    const records = await this.dataSource
      .createQueryBuilder()
      .from('attendance_records', 'r')
      .innerJoin('attendance_sheets', 'sh', 'sh.id = r.sheet_id')
      .innerJoin('study_sessions', 's', 's.id = sh.session_id')
      /**
       * r.note IS NOT SELECTED, AND MUST NOT BE.
       *
       * That column holds what a catechist wrote about that morning, to
       * other catechists ("bố đón sớm", "khóc suốt giờ"). It is the closest
       * thing in the schema to a note that LOOKS publishable and is not: no
       * tick box governs it, so nobody consented to a parent reading it.
       */
      .select(['s.id AS "sessionId"', 'r.status AS "status"'])
      .where('r.student_id = :personId', { personId })
      .andWhere('s.academic_year_id = :yearId', { yearId: academicYearId })
      .getRawMany<{ sessionId: string; status: AttendanceStatus }>();

    const bySession = new Map(records.map((r) => [r.sessionId, r]));
    const window = {
      effectiveFrom: enrolment?.effectiveFrom ?? '9999-12-31',
      effectiveTo: enrolment?.effectiveTo ?? null,
    };

    const rows: ParentAttendanceRow[] = sessions.map((s) => {
      const inWindow =
        s.date >= window.effectiveFrom &&
        (!window.effectiveTo || s.date <= window.effectiveTo);
      return {
        date: s.date,
        sessionType: s.sessionType,
        title: s.title,
        status: bySession.get(s.sessionId)?.status ?? null,
        scorable: s.sessionType !== SessionType.CANCELLED && inWindow,
      };
    });

    const scorable = selectScorableSessions(
      sessions.map((s) => ({
        sessionId: s.sessionId,
        date: s.date,
        isCancelled: s.sessionType === SessionType.CANCELLED,
      })),
      window,
      new Map(records.map((r) => [r.sessionId, r.status])),
    );

    return {
      rows,
      score: calculateAttendanceScore(
        scorable,
        await this.scoringFor(academicYearId),
      ),
    };
  }

  /** The formula in force for a year — highest version wins (decision #4). */
  private async scoringFor(academicYearId: string) {
    const config = await this.scoringConfigs.findOne({
      where: { academicYearId },
      order: { version: 'DESC' },
    });
    return {
      points: config?.points ?? DEFAULT_SCORING_POINTS,
      scaleTo: config?.scaleTo ?? DEFAULT_SCALE_TO,
    };
  }
}
