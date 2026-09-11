import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { nanoid } from 'nanoid';
import {
  AttendanceStatus,
  DEFAULT_SCALE_TO,
  DEFAULT_SCORING_POINTS,
  EnrollmentRole,
  EnrollmentStatus,
  PersonStatus,
  SessionType,
  STUDENT_SACRAMENTS,
  UserRole,
  calculateAttendanceScore,
  selectScorableSessions,
  type ListStudentsQuery,
  type StudentAttendanceHistory,
  type StudentAttendanceRow,
  type StudentContactPayload,
  type StudentListResponse,
  type StudentProfilePayload,
  type StudentSacramentDates,
  type StudentYearRow,
  type UpdateStudentDto,
  type UpdateYearNoteDto,
} from '@benhai/shared';
import { AcademicYear } from '../../entities/academic-year.entity';
import { AuditLog } from '../../entities/audit-log.entity';
import { Enrollment } from '../../entities/enrollment.entity';
import { Person } from '../../entities/person.entity';
import { Sacrament } from '../../entities/sacrament.entity';
import { ScoringConfig } from '../../entities/scoring-config.entity';
import { SensitiveAccessLog } from '../../entities/sensitive-access-log.entity';
import { StudentProfile } from '../../entities/student-profile.entity';
import { ClassScopeService } from '../access/class-scope.service';
import { SessionsService } from '../sessions/sessions.service';
import type { JwtPayload } from '../auth/jwt-payload';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE ROSTER AND THE PROFILE
 * ════════════════════════════════════════════════════════════════
 *
 * Reading, not writing — except for one admin-only edit path at the bottom.
 *
 * EVERY query in here is filtered by Enrollment BEFORE it returns, never
 * after. A catechist asking for "all students" gets the children in their own
 * classes because the SQL says so, not because a caller remembered to trim
 * the array afterwards. The difference matters the day someone adds a second
 * caller.
 *
 * The two sensitive fields — parentPhone and medicalNote — leave this service
 * through exactly ONE method (`readContact`), which always writes to
 * SensitiveAccessLog before returning. They are stripped from every other
 * payload, including the one the admin edit path returns.
 */
@Injectable()
export class StudentsService {
  private readonly logger = new Logger(StudentsService.name);

  constructor(
    @InjectRepository(Person)
    private readonly persons: Repository<Person>,
    @InjectRepository(StudentProfile)
    private readonly profiles: Repository<StudentProfile>,
    @InjectRepository(Sacrament)
    private readonly sacraments: Repository<Sacrament>,
    @InjectRepository(AcademicYear)
    private readonly years: Repository<AcademicYear>,
    @InjectRepository(ScoringConfig)
    private readonly scoringConfigs: Repository<ScoringConfig>,
    @InjectRepository(Enrollment)
    private readonly enrollments: Repository<Enrollment>,
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
    @InjectRepository(SensitiveAccessLog)
    private readonly sensitiveLogs: Repository<SensitiveAccessLog>,
    private readonly scope: ClassScopeService,
    private readonly sessions: SessionsService,
    private readonly dataSource: DataSource,
  ) {}

  // ───────────────────────────────────────────────────────────────
  //  THE LIST
  // ───────────────────────────────────────────────────────────────

  /**
   * Students in the current academic year.
   *
   * PAGED, not because a thousand rows is slow to send but because the
   * database is allowed to fall asleep (README decision #10) and a screen
   * that asks for everything on open is the one request that will time out
   * on a cold start. The search box is the fast path to one child; the
   * pages are for browsing a class.
   */
  async list(
    user: JwtPayload,
    query: ListStudentsQuery,
  ): Promise<StudentListResponse> {
    const year = await this.sessions.currentYear();
    const empty: StudentListResponse = {
      items: [],
      canManageRoster: user.role === UserRole.ADMIN,
      total: 0,
      page: query.page,
      pageSize: query.pageSize,
    };

    // Asking for ONE class is answered by the class rule, so a catechist can
    // open a class they co-teach without it having to appear in a list first.
    if (query.classGroupId) {
      await this.scope.assertCanReadClass(user, query.classGroupId);
    }

    const accessible = await this.scope.listAccessibleClassIds(user);
    if (Array.isArray(accessible) && accessible.length === 0) return empty;

    /**
     * ════════════════════════════════════════════════════════════════
     *  THE REGISTER IS PEOPLE, AND THE CLASS IS AN ATTRIBUTE OF ONE YEAR
     * ════════════════════════════════════════════════════════════════
     *
     * This query used to start FROM enrollments, which quietly made "being a
     * student here" mean "having a class in the current academic year". A
     * child added in August, before xếp lớp, existed in the database and on
     * no screen at all — including the screen an admin would open to assign
     * them.
     *
     * So it starts from `student_profiles`, exactly as the catechist register
     * starts from `catechist_profiles`, and this year's enrolment is a LEFT
     * JOIN hanging off it. A person is on the register because they are a
     * student of this parish; which class they sit in is a fact about one
     * year, and it is allowed to be missing.
     *
     * THE JOIN STAYS INNER FOR A CATECHIST. "Every child in the parish" is
     * not a list a huynh trưởng may have, and a child with no class is in
     * none of their classes — so when the scope is a list of class ids the
     * enrolment is required, which is the same rule as before for them.
     */
    const scoped = accessible !== 'ALL' || query.classGroupId != null;

    const base = this.dataSource
      .createQueryBuilder()
      .from('student_profiles', 'sp')
      .innerJoin('persons', 'p', 'p.id = sp.person_id')
      [scoped ? 'innerJoin' : 'leftJoin'](
        'enrollments',
        'e',
        `e.person_id = p.id
           AND e.academic_year_id = :yearId
           AND e.role = :role
           AND e.status = :status
           AND (e.effective_to IS NULL OR e.effective_to >= CURRENT_DATE)`,
        {
          yearId: year.id,
          role: EnrollmentRole.STUDENT,
          status: EnrollmentStatus.ENROLLED,
        },
      )
      .leftJoin('class_groups', 'c', 'c.id = e.class_group_id')
      .leftJoin('divisions', 'd', 'd.id = c.division_id')
      /*
        INACTIVE people are off the register. Archiving a child closes their
        enrolment AND marks the person inactive, so the left join alone would
        bring them back the moment the class filter is dropped — as somebody
        with no class, sitting in the "chưa xếp lớp" list forever.
      */
      .where('p.status = :active', { active: PersonStatus.ACTIVE });

    if (query.classGroupId) {
      base.andWhere('e.class_group_id = :classGroupId', {
        classGroupId: query.classGroupId,
      });
    } else if (accessible !== 'ALL') {
      base.andWhere('e.class_group_id IN (:...ids)', { ids: accessible });
    }

    /**
     * The filter that makes xếp lớp possible: "ai chưa có lớp".
     *
     * Three named values rather than a boolean, for the reason spelled out on
     * listCatechistsQuerySchema — `z.coerce.boolean()` reads the string
     * "false" as true, so a flag written that way is a filter that cannot be
     * turned off.
     */
    if (!scoped) {
      if (query.assignment === 'ASSIGNED') base.andWhere('e.id IS NOT NULL');
      if (query.assignment === 'UNASSIGNED') base.andWhere('e.id IS NULL');
    }

    if (query.q) {
      // The QR card code is matched exactly and the names loosely: someone
      // reading a code off a card wants that one child, while someone typing
      // "Ngoc" wants every Ngọc in the class to choose from.
      base.andWhere(
        `(p.full_name ILIKE :like OR p.saint_name ILIKE :like OR p.public_code = :exact)`,
        { like: `%${query.q}%`, exact: query.q },
      );
    }

    const total = Number(
      (
        await base
          .clone()
          .select('COUNT(*)', 'count')
          .getRawOne<{ count: string }>()
      )?.count ?? 0,
    );

    const rows = await base
      .select([
        'p.id AS "personId"',
        'p.public_code AS "publicCode"',
        'p.saint_name AS "saintName"',
        'p.full_name AS "fullName"',
        'p.avatar_url AS "avatarUrl"',
        'p.gender AS "gender"',
        // ::text on every date column, everywhere in this file. A raw query
        // bypasses TypeORM's entity hydration, so pg hands back a JS Date at
        // the SERVER's midnight — which serialises as an ISO timestamp and
        // lands on the wrong DAY once the timezone is applied. The whole
        // contract (and selectScorableSessions) is YYYY-MM-DD strings.
        'p.date_of_birth::text AS "dateOfBirth"',
        'c.id AS "classGroupId"',
        'c.name AS "className"',
        'd.name AS "divisionName"',
        'e.status AS "enrollmentStatus"',
      ])
      // NULLS LAST so the children with no class yet sit at the BOTTOM of the
      // list rather than at the top of it: the register is read to look
      // somebody up far more often than it is read to do xếp lớp, and the
      // "chưa xếp lớp" filter is how you go looking for them on purpose.
      .orderBy('d.display_order', 'ASC', 'NULLS LAST')
      .addOrderBy('c.display_order', 'ASC', 'NULLS LAST')
      // Vietnamese names file under the GIVEN name — the last word. Sorting on
      // the whole string groups the parish by surname, and half of them are
      // Nguyễn. Same rule as the attendance roster, deliberately.
      .addOrderBy(`substring(p.full_name from '[^ ]+$')`, 'ASC')
      .addOrderBy('p.full_name', 'ASC')
      .offset((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .getRawMany<StudentListResponse['items'][number]>();

    return {
      items: rows,
      canManageRoster: user.role === UserRole.ADMIN,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  // ───────────────────────────────────────────────────────────────
  //  THE PROFILE
  // ───────────────────────────────────────────────────────────────

  async getProfile(
    user: JwtPayload,
    personId: string,
  ): Promise<StudentProfilePayload> {
    await this.scope.assertCanReadStudent(user, personId);

    // relations named explicitly — decision #8. A forgotten relation reads as
    // undefined with no TypeScript warning, and here that would silently
    // report every child as having no parent contact on file.
    const person = await this.persons.findOne({
      where: { id: personId },
      relations: { studentProfile: true },
    });
    if (!person) throw new NotFoundException('Không tìm thấy học viên');

    const years = await this.loadYears(personId);
    if (years.length === 0) {
      // Catechists are Persons too. This endpoint is the student profile, and
      // returning a catechist through it would hand the caller a page whose
      // every section is empty rather than a clear "wrong person".
      throw new NotFoundException(
        'Người này chưa từng ghi danh với tư cách học viên',
      );
    }

    const current = years.find((y) => y.isCurrent && y.classGroupId) ?? null;

    /**
     * Computed once and used twice — for `canViewContact` and to decide
     * whether the parent's code travels at all. Deliberately the SAME
     * question: this population can already read the parent's phone number
     * through the logged endpoint, so a code that lets them read the child's
     * own attendance grants them nothing they did not have.
     *
     * Unlike the phone, reading the code is NOT written to
     * SensitiveAccessLog. That log exists to answer "who looked up a family's
     * number"; the code is on a slip these same people print and hand out,
     * and logging every profile open would bury the reads that matter.
     */
    const trusted =
      this.mayEdit(user) ||
      (await this.scope.isCatechistOfStudent(user, personId));

    return {
      personId: person.id,
      publicCode: person.publicCode,
      parentCode: trusted ? person.parentCode : null,
      saintName: person.saintName,
      fullName: person.fullName,
      avatarUrl: person.avatarUrl,
      gender: person.gender,
      dateOfBirth: person.dateOfBirth,
      status: person.status,
      generalNote: person.generalNote,

      parentName: person.studentProfile?.parentName ?? null,
      parentRelation: person.studentProfile?.parentRelation ?? null,
      // The values themselves never travel in this payload — only whether
      // there is anything to fetch through the logged endpoint.
      hasParentPhone: Boolean(
        person.studentProfile?.parentPhone ?? person.studentProfile?.altParentPhone,
      ),
      hasMedicalNote: Boolean(person.studentProfile?.medicalNote),

      currentClass: current
        ? {
            classGroupId: current.classGroupId as string,
            className: current.className as string,
            divisionName: current.divisionName as string,
          }
        : null,

      years,
      sacraments: await this.loadSacramentDates(personId),

      canEdit: this.mayEdit(user),
      // ADMIN alone. See StudentProfilePayload.canManageRoster: deciding who
      // is on the register is a narrower permission than editing a record.
      canManageRoster: user.role === UserRole.ADMIN,
      canViewContact: trusted,
    };
  }

  /** Every academic year this child has been enrolled in, newest first. */
  private async loadYears(personId: string): Promise<StudentYearRow[]> {
    return this.dataSource
      .createQueryBuilder()
      .from('enrollments', 'e')
      .innerJoin('academic_years', 'y', 'y.id = e.academic_year_id')
      .leftJoin('class_groups', 'c', 'c.id = e.class_group_id')
      .leftJoin('divisions', 'd', 'd.id = c.division_id')
      .select([
        'e.id AS "enrollmentId"',
        'y.id AS "academicYearId"',
        'y.name AS "academicYearName"',
        'c.id AS "classGroupId"',
        'c.name AS "className"',
        'd.name AS "divisionName"',
        'e.status AS "status"',
        'e.effective_from::text AS "effectiveFrom"',
        'e.effective_to::text AS "effectiveTo"',
        'e.note_for_year AS "noteForYear"',
        'e.note_for_year_public AS "noteForYearPublic"',
        'y.is_current AS "isCurrent"',
      ])
      .where('e.person_id = :personId', { personId })
      .andWhere('e.role = :role', { role: EnrollmentRole.STUDENT })
      .orderBy('y.start_date', 'DESC')
      .getRawMany<StudentYearRow>();
  }

  /**
   * The three dates a catechism record turns on, keyed by type.
   *
   * EARLIEST wins if a type somehow has two rows. A person is baptised once;
   * a duplicate is a data-entry mistake, and quietly showing the later of the
   * two would report the mistake as the fact. The earlier date is the one the
   * parish register will agree with.
   */
  private async loadSacramentDates(
    personId: string,
  ): Promise<StudentSacramentDates> {
    const rows = await this.sacraments.find({
      where: { personId },
      order: { date: 'ASC' },
    });

    const dates = Object.fromEntries(
      STUDENT_SACRAMENTS.map((type) => [type, null]),
    ) as StudentSacramentDates;

    for (const row of rows) {
      const type = row.type as keyof StudentSacramentDates;
      if (type in dates && dates[type] === null) dates[type] = row.date;
    }
    return dates;
  }

  // ───────────────────────────────────────────────────────────────
  //  ATTENDANCE, ONE CHILD AT A TIME
  // ───────────────────────────────────────────────────────────────

  /**
   * Every Sunday of one academic year, from this child's point of view, with
   * the attendance score computed live from the same pure functions the
   * report will use (README decision #4).
   *
   * The list is built from the SESSION CALENDAR and not from the attendance
   * records: a week nobody took attendance for has no record at all, and a
   * screen built from records would simply not show that week — which is the
   * one thing a parent asking "why is my child's score low?" needs to see.
   */
  async getAttendanceHistory(
    user: JwtPayload,
    personId: string,
    academicYearId?: string | null,
  ): Promise<StudentAttendanceHistory> {
    await this.scope.assertCanReadStudent(user, personId);

    const year = academicYearId
      ? await this.years.findOne({ where: { id: academicYearId } })
      : await this.sessions.currentYear();
    if (!year) throw new NotFoundException('Không tìm thấy niên khóa');

    const enrolment = await this.dataSource
      .createQueryBuilder()
      .from('enrollments', 'e')
      .leftJoin('class_groups', 'c', 'c.id = e.class_group_id')
      .select([
        'e.class_group_id AS "classGroupId"',
        'c.name AS "className"',
        'e.effective_from::text AS "effectiveFrom"',
        'e.effective_to::text AS "effectiveTo"',
      ])
      .where('e.person_id = :personId', { personId })
      .andWhere('e.academic_year_id = :yearId', { yearId: year.id })
      .andWhere('e.role = :role', { role: EnrollmentRole.STUDENT })
      .andWhere('e.status = :status', { status: EnrollmentStatus.ENROLLED })
      .getRawOne<{
        classGroupId: string | null;
        className: string | null;
        effectiveFrom: string;
        effectiveTo: string | null;
      }>();

    const sessions = await this.dataSource
      .createQueryBuilder()
      .from('study_sessions', 's')
      .select([
        's.id AS "sessionId"',
        's.date::text AS "date"',
        's.session_type AS "sessionType"',
        's.title AS "title"',
      ])
      .where('s.academic_year_id = :yearId', { yearId: year.id })
      /**
       * A THIRD PITFALL, alongside the two in scoring.ts: SUNDAYS THAT HAVE
       * NOT HAPPENED YET.
       *
       * The calendar for a whole year is created up front, and every session
       * with no record scores as an absence. Counting the fifty Sundays still
       * to come would put every child in the parish near zero from September
       * to May — a number that is wrong in the most demoralising possible
       * direction, and that a parent would see on a report.
       *
       * Filtered here rather than in scoring.ts because that file is pure by
       * design: it never reads a clock, which is what makes the grading
       * policy replayable. Today is the caller's business.
       */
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
      .select([
        's.id AS "sessionId"',
        'r.status AS "status"',
        'r.note AS "note"',
        'sh.id AS "sheetId"',
        'sh.status AS "sheetStatus"',
      ])
      .where('r.student_id = :personId', { personId })
      .andWhere('s.academic_year_id = :yearId', { yearId: year.id })
      .getRawMany<{
        sessionId: string;
        status: AttendanceStatus;
        note: string | null;
        sheetId: string;
        sheetStatus: StudentAttendanceRow['sheetStatus'];
      }>();

    const bySession = new Map(records.map((r) => [r.sessionId, r]));

    const enrolmentWindow = {
      effectiveFrom: enrolment?.effectiveFrom ?? '9999-12-31',
      effectiveTo: enrolment?.effectiveTo ?? null,
    };

    const rows: StudentAttendanceRow[] = sessions.map((s) => {
      const record = bySession.get(s.sessionId);
      const inWindow =
        s.date >= enrolmentWindow.effectiveFrom &&
        (!enrolmentWindow.effectiveTo || s.date <= enrolmentWindow.effectiveTo);

      return {
        sessionId: s.sessionId,
        date: s.date,
        sessionType: s.sessionType,
        title: s.title,
        status: record?.status ?? null,
        note: record?.note ?? null,
        sheetId: record?.sheetId ?? null,
        sheetStatus: record?.sheetStatus ?? null,
        scorable: s.sessionType !== SessionType.CANCELLED && inWindow,
      };
    });

    // THE SAME two pure functions the report and the printed score use. The
    // number on this screen and the number on the report card are computed by
    // one implementation, so they cannot drift apart.
    const scorable = selectScorableSessions(
      sessions.map((s) => ({
        sessionId: s.sessionId,
        date: s.date,
        isCancelled: s.sessionType === SessionType.CANCELLED,
      })),
      enrolmentWindow,
      new Map(records.map((r) => [r.sessionId, r.status])),
    );

    return {
      personId,
      academicYearId: year.id,
      academicYearName: year.name,
      classGroupId: enrolment?.classGroupId ?? null,
      className: enrolment?.className ?? null,
      rows,
      score: calculateAttendanceScore(scorable, await this.scoringFor(year.id)),
      canEdit: this.mayEdit(user),
    };
  }

  /**
   * The formula in force for a year. ScoringConfig is versioned and never
   * edited in place (decision #4), so the highest version is the current one.
   * A year with no config at all falls back to the shared defaults rather
   * than failing — a fresh install must still be able to show a score.
   */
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

  // ───────────────────────────────────────────────────────────────
  //  EDITING — ADMIN / MANAGER ONLY
  // ───────────────────────────────────────────────────────────────

  /**
   * Change a child's own details.
   *
   * PARTIAL: only the keys actually present are touched. The AuditLog entry
   * records only those keys too, so "what did they change on 3 March" reads
   * as three fields rather than as the whole record twice.
   */
  async update(
    user: JwtPayload,
    personId: string,
    dto: UpdateStudentDto,
    ipAddress: string | null,
  ): Promise<StudentProfilePayload> {
    if (!this.mayEdit(user)) {
      throw new ForbiddenException(
        'Chỉ Admin/Quản lý mới sửa được thông tin học viên',
      );
    }

    const person = await this.persons.findOne({
      where: { id: personId },
      relations: { studentProfile: true },
    });
    if (!person) throw new NotFoundException('Không tìm thấy học viên');

    const personKeys = [
      'saintName',
      'fullName',
      'gender',
      'dateOfBirth',
      'status',
      'generalNote',
    ] as const;
    const profileKeys = [
      'parentName',
      'parentRelation',
      'parentPhone',
      'altParentPhone',
      'medicalNote',
    ] as const;

    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};

    for (const key of personKeys) {
      if (!(key in dto)) continue;
      const next = dto[key];
      if (person[key] === next) continue;
      before[key] = person[key];
      after[key] = next;
      (person[key] as unknown) = next;
    }

    let profile = person.studentProfile ?? null;
    const touchesProfile = profileKeys.some((k) => k in dto);
    if (touchesProfile) {
      // A child imported without any parent details has no profile row yet.
      profile ??= this.profiles.create({ personId });
      for (const key of profileKeys) {
        if (!(key in dto)) continue;
        const next = dto[key] ?? null;
        if (profile[key] === next) continue;
        /**
         * THE VALUES OF THE TWO SENSITIVE FIELDS ARE NOT WRITTEN TO THE LOG.
         *
         * AuditLog is read by more people than may read a parent's phone
         * number, and a phone number copied into a jsonb column is a phone
         * number that has escaped SensitiveAccessLog entirely. Recording
         * that the field changed is enough to answer the question the log
         * exists for.
         */
        const sensitive =
          key === 'parentPhone' || key === 'altParentPhone' || key === 'medicalNote';
        before[key] = sensitive ? mask(profile[key], 'before') : profile[key];
        after[key] = sensitive ? mask(next, 'after') : next;
        profile[key] = next;
      }
    }

    /**
     * The sacraments live in their own table, one row per type.
     *
     * Only the DATE is touched. A row created years ago by whoever
     * reconciled the paper register carries place, minister and register
     * number; a correction to the date here must not blank those, so an
     * existing row is updated in place and only a missing one is created.
     */
    const sacramentWrites: Sacrament[] = [];
    const sacramentDeletes: Sacrament[] = [];
    if (dto.sacraments) {
      const existing = await this.sacraments.find({ where: { personId } });

      for (const type of STUDENT_SACRAMENTS) {
        if (!(type in dto.sacraments)) continue;
        const next = dto.sacraments[type] ?? null;
        const row = existing.find((r) => r.type === type) ?? null;
        const before_ = row?.date ?? null;
        if (before_ === next) continue;

        before[`sacrament.${type}`] = before_;
        after[`sacrament.${type}`] = next;

        if (next === null) {
          // Clearing a date means the sacrament was recorded in error — there
          // is no such thing as an undated one, and a row with a null date
          // would sort and score as if it existed.
          if (row) sacramentDeletes.push(row);
          continue;
        }
        if (row) {
          row.date = next;
          sacramentWrites.push(row);
        } else {
          sacramentWrites.push(this.sacraments.create({ personId, type, date: next }));
        }
      }
    }

    if (Object.keys(after).length === 0) {
      // Nothing actually differed. Saving anyway would file an audit entry
      // that says nothing changed, which is noise in the one log that has to
      // stay readable.
      return this.getProfile(user, personId);
    }

    await this.dataSource.transaction(async (m) => {
      await m.save(person);
      if (profile) await m.save(StudentProfile, profile);
      if (sacramentWrites.length > 0) await m.save(Sacrament, sacramentWrites);
      if (sacramentDeletes.length > 0) await m.remove(sacramentDeletes);
      await m.save(
        m.create(AuditLog, {
          actorId: user.sub,
          action: 'student.update',
          entity: 'persons',
          entityId: person.id,
          before,
          after,
          reason: null,
          ipAddress,
        }),
      );
    });

    return this.getProfile(user, personId);
  }

  /**
   * The teacher's assessment of one child for ONE ACADEMIC YEAR.
   *
   * Written against the Enrollment row, which is already keyed by (person,
   * year, class) — so the note cannot drift onto the wrong year, and a child
   * repeating a year gets two notes rather than one overwritten twice.
   *
   * The enrolment id is verified to belong to this child. It arrives in the
   * URL beside the person id and only the person id has been checked; without
   * this, an id copied from another child's profile would write a note onto
   * that child's year while every log line named this one.
   */
  async updateYearNote(
    user: JwtPayload,
    personId: string,
    enrollmentId: string,
    dto: UpdateYearNoteDto,
    ipAddress: string | null,
  ): Promise<StudentYearRow[]> {
    if (!this.mayEdit(user)) {
      throw new ForbiddenException('Chỉ Admin/Quản lý mới sửa được nhận xét');
    }

    const enrolment = await this.enrollments.findOne({
      where: { id: enrollmentId, personId },
    });
    if (!enrolment) {
      throw new NotFoundException('Không tìm thấy niên khóa này của học viên');
    }

    const before = enrolment.noteForYear;
    const next = dto.noteForYear?.trim() || null;

    /**
     * A note with no text cannot be published.
     *
     * Clearing the text while the box stayed ticked would leave an enrolment
     * flagged as "parents may read this" with nothing to read — harmless
     * today, and exactly the state that republishes itself the moment
     * somebody types a new note into it next March.
     */
    const beforePublic = enrolment.noteForYearPublic;
    const nextPublic = next === null ? false : dto.noteForYearPublic;

    if (before === next && beforePublic === nextPublic) {
      return this.loadYears(personId);
    }

    enrolment.noteForYear = next;
    enrolment.noteForYearPublic = nextPublic;

    await this.dataSource.transaction(async (m) => {
      await m.save(enrolment);
      await m.save(
        m.create(AuditLog, {
          actorId: user.sub,
          action: 'enrollment.note',
          entity: 'enrollments',
          entityId: enrolment.id,
          /**
           * THE FLAG IS AUDITED ALONGSIDE THE TEXT, and this is the only
           * record of who published a note about a child. "Ai cho phụ huynh
           * xem cái này?" is a question that gets asked exactly once, in an
           * unpleasant conversation, and the answer has to be here — a log
           * that recorded only the wording would show the note changing on a
           * day nobody wrote anything.
           */
          before: { noteForYear: before, noteForYearPublic: beforePublic },
          after: { noteForYear: next, noteForYearPublic: nextPublic },
          reason: null,
          ipAddress,
        }),
      );
    });

    return this.loadYears(personId);
  }

  // ───────────────────────────────────────────────────────────────
  //  THE PARENT'S CODE
  // ───────────────────────────────────────────────────────────────

  /**
   * Issue a fresh parentCode, killing the one on the slip already sent home.
   *
   * ADMIN/MANAGER only, one step stricter than reading it.
   *
   * Rotation is destructive in a way a parent feels, and deliberately so:
   * every browser already holding a session opened with the old code loses
   * access at its next request, because the parent cookie carries a
   * fingerprint of the code it was minted from and ParentService re-checks it
   * against this column every time (see codeFingerprint). Without that, this
   * button would only stop the old slip from opening NEW sessions — useless
   * for the two cases that matter, since in both of them the browser that
   * must lose access already has a cookie: a slip lost in a schoolbag, and a
   * family where somebody should no longer be reading the child's record.
   */
  async rotateParentCode(
    user: JwtPayload,
    personId: string,
    ipAddress: string | null,
  ): Promise<{ parentCode: string }> {
    if (!this.mayEdit(user)) {
      throw new ForbiddenException('Chỉ Admin/Quản lý mới cấp lại mã phụ huynh');
    }

    const person = await this.persons.findOne({ where: { id: personId } });
    if (!person) throw new NotFoundException('Không tìm thấy học viên');

    const before = person.parentCode;
    person.parentCode = nanoid(16);

    await this.dataSource.transaction(async (m) => {
      await m.save(person);
      await m.save(
        m.create(AuditLog, {
          actorId: user.sub,
          action: 'person.parentCode.rotate',
          entity: 'persons',
          entityId: person.id,
          /**
           * NEITHER CODE IS WRITTEN TO THE LOG — only that one replaced
           * another. AuditLog is read by more people than may read the code
           * itself, and a log that quotes a live credential is a second,
           * unguarded copy of it.
           */
          before: { hadParentCode: before !== null },
          after: { hadParentCode: true },
          reason: null,
          ipAddress,
        }),
      );
    });

    return { parentCode: person.parentCode };
  }

  // ───────────────────────────────────────────────────────────────
  //  THE PARENT PHONE — THE ONLY WAY OUT, AND IT IS LOGGED
  // ───────────────────────────────────────────────────────────────

  /**
   * parentPhone and medicalNote, with the read recorded.
   *
   * IN SCOPE: the academic board, or a catechist who runs this child's class
   * THIS academic year. Three conditions, not one — access expires with the
   * year (see StudentProfile).
   *
   * BREAK GLASS: anyone else may read it by typing a reason. The real
   * scenario is the homeroom catechist being away, a child feeling unwell,
   * and the duty officer needing to call right now. The log marks it
   * outOfScope. Permitted-but-traceable beats blocked, which would only push
   * people into reading numbers to each other over Zalo.
   */
  async readContact(
    user: JwtPayload,
    personId: string,
    reason: string | null,
  ): Promise<StudentContactPayload> {
    const inScope =
      this.mayEdit(user) ||
      (await this.scope.isCatechistOfStudent(user, personId));

    if (!inScope && !reason) {
      throw new ForbiddenException(
        'Bạn không phụ trách lớp của em này. Nhập lý do để xem số điện thoại — lượt xem sẽ được ghi lại và báo Ban học vụ.',
      );
    }

    const person = await this.persons.findOne({
      where: { id: personId },
      relations: { studentProfile: true },
    });
    if (!person) throw new NotFoundException('Không tìm thấy học viên');

    // Logged BEFORE the value is returned, and awaited: a log written after
    // the response, or fired and forgotten, is a log that loses exactly the
    // reads that crashed halfway.
    await this.sensitiveLogs.save(
      this.sensitiveLogs.create({
        personId,
        viewerId: user.sub,
        field: 'parentPhone',
        reason,
        outOfScope: !inScope,
      }),
    );

    if (!inScope) {
      this.logger.warn(
        `Break-glass contact read person=${personId} by=${user.sub} reason="${reason}"`,
      );
    }

    return {
      parentName: person.studentProfile?.parentName ?? null,
      parentRelation: person.studentProfile?.parentRelation ?? null,
      parentPhone: person.studentProfile?.parentPhone ?? null,
      altParentPhone: person.studentProfile?.altParentPhone ?? null,
      medicalNote: person.studentProfile?.medicalNote ?? null,
      outOfScope: !inScope,
    };
  }

  private mayEdit(user: JwtPayload): boolean {
    return user.role === UserRole.ADMIN || user.role === UserRole.MANAGER;
  }
}

/**
 * Says WHAT HAPPENED to a sensitive field without ever saying what it holds.
 *
 * Not the value, and not its length either — two ten-digit phone numbers
 * would then produce identical before/after entries and the log would read as
 * if nothing had changed. Whoever needs the value itself asks for it through
 * readContact, which logs them for it.
 */
function mask(
  value: string | null | undefined,
  side: 'before' | 'after',
): string {
  if (side === 'before') return value ? '(đã có giá trị)' : '(trống)';
  return value ? '(đã đặt giá trị mới)' : '(đã xóa)';
}
