import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { nanoid } from 'nanoid';
import {
  EnrollmentRole,
  EnrollmentStatus,
  PersonStatus,
  UserRole,
  type ArchivePersonDto,
  type AssignStudentResult,
  type AssignStudentsDto,
  type AssignStudentsResponse,
  type CreateStudentDto,
  type RemovePersonResult,
} from '@benhai/shared';
import { AcademicYear } from '../../entities/academic-year.entity';
import { AuditLog } from '../../entities/audit-log.entity';
import { ClassGroup } from '../../entities/class-group.entity';
import { Enrollment } from '../../entities/enrollment.entity';
import { Person } from '../../entities/person.entity';
import { StudentProfile } from '../../entities/student-profile.entity';
import { PersonHistoryService } from '../access/person-history.service';
import { SessionsService } from '../sessions/sessions.service';
import type { JwtPayload } from '../auth/jwt-payload';
import { closeForTransfer, maxDate } from './enrolment-window';

/**
 * ════════════════════════════════════════════════════════════════
 *  WHO IS IN THE PARISH, AND WHICH CLASS THEY SIT IN
 * ════════════════════════════════════════════════════════════════
 *
 * Adding a child, moving children between classes, and taking a child off
 * the roster. StudentsService reads and edits ONE child's details; this is
 * the register itself — the operations that change who is on it.
 *
 * Kept in its own file because they share one rule that nothing else in the
 * app shares, and it is the rule everything here is built around:
 *
 *   ═══ AN ENROLMENT IS A DATED WINDOW, NEVER A FIELD ═══
 *
 * Every roster in the app is resolved AS OF THE SESSION'S DATE — see
 * ClassScopeService.resolveClassRosterIds and AttendanceService.loadRoster.
 * So "chuyển em này sang lớp 4B" cannot be an UPDATE of a class_group_id: it
 * has to CLOSE the old window the day before and OPEN a new one. Overwrite
 * the row instead and October's sheet quietly redraws itself — the child
 * vanishes from the class they actually sat in and appears, marked absent
 * for weeks, in one they had not joined yet.
 *
 * The same rule is why "xóa" is an archive. Removing the row would leave
 * every sheet that names them pointing at nobody.
 *
 * ADMIN ONLY, all of it. The academic board edits a child's details and
 * their year note (StudentsService); deciding who is on the register and
 * which class they sit in is an admin act.
 */
@Injectable()
export class StudentRosterService {
  constructor(
    @InjectRepository(Person)
    private readonly persons: Repository<Person>,
    @InjectRepository(Enrollment)
    private readonly enrollments: Repository<Enrollment>,
    @InjectRepository(ClassGroup)
    private readonly classGroups: Repository<ClassGroup>,
    @InjectRepository(AcademicYear)
    private readonly years: Repository<AcademicYear>,
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
    private readonly history: PersonHistoryService,
    private readonly sessions: SessionsService,
    private readonly dataSource: DataSource,
  ) {}

  // ───────────────────────────────────────────────────────────────
  //  ADDING
  // ───────────────────────────────────────────────────────────────

  /**
   * A new child: the Person and their StudentProfile — and, only if a class
   * was named, an enrolment.
   *
   * ════════════════════════════════════════════════════════════════
   *  THE PERSON DOES NOT BELONG TO AN ACADEMIC YEAR
   * ════════════════════════════════════════════════════════════════
   *
   * A child belongs to the parish. An ENROLMENT belongs to a year — it is the
   * row that says which class they sat in, and there is one per year they
   * attend. Conflating the two would mean a child added in August, before xếp
   * lớp, could not exist; and the screen that would assign them is the very
   * screen that could not list them.
   *
   * So the class here is OPTIONAL, and when it is given the enrolment is
   * written into THAT CLASS'S OWN year rather than into "whichever year is
   * current". A class id already names its year; asking the current-year
   * table again would be a second answer to a question already answered, and
   * the two would disagree the moment somebody prepares next year's classes.
   *
   * TWO CODES, AND THEY ARE NOT THE SAME SECRET. publicCode is on the child's
   * own card; parentCode is printed on the parent's slip and opens the parent
   * portal. Both are minted here because a child created without a
   * parentCode has a portal that can never be opened without an admin
   * rotating one first.
   */
  async create(
    user: JwtPayload,
    dto: CreateStudentDto,
    ipAddress: string | null,
  ): Promise<{ personId: string }> {
    this.assertAdmin(user);

    const classGroup = dto.classGroupId
      ? await this.requireClass(dto.classGroupId)
      : null;
    const year = classGroup
      ? await this.requireYear(classGroup.academicYearId)
      : null;
    const effectiveFrom = year ? this.startDateWithin(year, null) : null;

    const personId = await this.dataSource.transaction(async (m) => {
      const person = await m.save(
        m.create(Person, {
          publicCode: nanoid(12),
          parentCode: nanoid(12),
          saintName: dto.saintName,
          fullName: dto.fullName,
          gender: dto.gender,
          dateOfBirth: dto.dateOfBirth ?? null,
          status: dto.status,
          generalNote: dto.generalNote ?? null,
        }),
      );

      await m.save(
        m.create(StudentProfile, {
          personId: person.id,
          parentName: dto.parentName ?? null,
          parentPhone: dto.parentPhone ?? null,
          parentRelation: dto.parentRelation ?? null,
          medicalNote: dto.medicalNote ?? null,
        }),
      );

      if (classGroup && year && effectiveFrom) {
        await m.save(
          m.create(Enrollment, {
            personId: person.id,
            academicYearId: year.id,
            classGroupId: classGroup.id,
            role: EnrollmentRole.STUDENT,
            isPrimary: false,
            status: EnrollmentStatus.ENROLLED,
            effectiveFrom,
          }),
        );
      }

      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'student.create',
          entity: 'persons',
          entityId: person.id,
          before: null,
          after: {
            saintName: dto.saintName,
            fullName: dto.fullName,
            classGroupId: classGroup?.id ?? null,
            className: classGroup?.name ?? null,
            effectiveFrom,
          },
          reason: null,
          ipAddress,
        }),
      );

      return person.id;
    });

    return { personId };
  }

  // ───────────────────────────────────────────────────────────────
  //  XẾP LỚP
  // ───────────────────────────────────────────────────────────────

  /**
   * Put a list of children into one class, from one date.
   *
   * ONE CALL FOR ONE CHILD AND FOR TWO HUNDRED. The profile screen's "chuyển
   * lớp" sends a list of one; the roster screen's tick-boxes send a division.
   * A separate single-child endpoint would be a second implementation of the
   * close-then-open rule, and that rule is the one thing here that must never
   * have two versions.
   *
   * ALL OR NOTHING. One transaction: an afternoon of xếp lớp that half
   * succeeded, with no way to tell which half, is worse than one that failed.
   *
   * A child ALREADY in the target class on this date is reported UNCHANGED
   * and not written. Re-running the same assignment — which happens, because
   * the person doing it cannot remember who they already did — must not close
   * and reopen an enrolment, because that leaves a one-day hole in the window
   * and the child drops off that Sunday's roster.
   */
  async assign(
    user: JwtPayload,
    dto: AssignStudentsDto,
    ipAddress: string | null,
  ): Promise<AssignStudentsResponse> {
    this.assertAdmin(user);

    /*
      The year comes from the CLASS. Xếp lớp for next September is done in
      August, and resolving "current" here would refuse it — or, worse, write
      the enrolment into this year against a class belonging to the next one.
    */
    const classGroup = await this.requireClass(dto.classGroupId);
    const year = await this.requireYear(classGroup.academicYearId);
    const effectiveFrom = this.startDateWithin(year, dto.effectiveFrom ?? null);

    const people = await this.persons.find({
      where: dto.studentIds.map((id) => ({ id })),
    });
    if (people.length !== new Set(dto.studentIds).size) {
      throw new NotFoundException('Có học viên không tồn tại trong danh sách');
    }

    const results = await this.dataSource.transaction(async (m) => {
      const out: AssignStudentResult[] = [];

      for (const person of people) {
        const open = await m.find(Enrollment, {
          where: {
            personId: person.id,
            academicYearId: year.id,
            role: EnrollmentRole.STUDENT,
            status: EnrollmentStatus.ENROLLED,
          },
          relations: { classGroup: true },
        });

        const already = open.find(
          (e) =>
            e.classGroupId === classGroup.id &&
            (e.effectiveTo === null || e.effectiveTo >= effectiveFrom),
        );
        if (already) {
          out.push({
            personId: person.id,
            fullName: person.fullName,
            outcome: 'UNCHANGED',
            fromClassName: null,
          });
          continue;
        }

        /**
         * CLOSED THE DAY BEFORE, and NOT clamped to the day it opened.
         *
         * Two windows sharing a date put the child on two rosters for that
         * Sunday and two catechists mark them — which is exactly what a
         * same-day correction produced while this was clamped. See
         * closeForTransfer for the full reasoning.
         */
        const closedAt = closeForTransfer(effectiveFrom);
        let fromClassName: string | null = null;

        for (const old of open) {
          fromClassName = old.classGroup?.name ?? fromClassName;
          old.status = EnrollmentStatus.TRANSFERRED_OUT;
          old.effectiveTo = closedAt;
          old.reason = dto.reason ?? `Chuyển sang ${classGroup.name}`;
          await m.save(old);
        }

        /*
          REUSE a row for this same class if one exists — the table is unique
          on (person, year, class, role), so a child coming back to the class
          they left in October is a REOPENING. An insert would throw, on the
          day somebody is fixing a mistake.
        */
        const previous = await m.findOne(Enrollment, {
          where: {
            personId: person.id,
            academicYearId: year.id,
            classGroupId: classGroup.id,
            role: EnrollmentRole.STUDENT,
          },
        });

        if (previous) {
          previous.status = EnrollmentStatus.ENROLLED;
          previous.effectiveFrom = effectiveFrom;
          previous.effectiveTo = null;
          previous.reason = dto.reason ?? null;
          await m.save(previous);
        } else {
          await m.save(
            m.create(Enrollment, {
              personId: person.id,
              academicYearId: year.id,
              classGroupId: classGroup.id,
              role: EnrollmentRole.STUDENT,
              isPrimary: false,
              status: EnrollmentStatus.ENROLLED,
              effectiveFrom,
              reason: dto.reason ?? null,
            }),
          );
        }

        out.push({
          personId: person.id,
          fullName: person.fullName,
          outcome: fromClassName ? 'TRANSFERRED' : 'ENROLLED',
          fromClassName,
        });
      }

      /**
       * ONE audit row for the whole xếp lớp, listing who moved.
       *
       * Two hundred rows saying "a child changed class" would bury the thing
       * the trail exists to answer — who reorganised the classes, when, and
       * into what.
       */
      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'student.assign',
          entity: 'class_groups',
          entityId: classGroup.id,
          before: null,
          after: {
            className: classGroup.name,
            effectiveFrom,
            moved: out.filter((r) => r.outcome !== 'UNCHANGED').length,
            students: out
              .filter((r) => r.outcome !== 'UNCHANGED')
              .map((r) => ({
                personId: r.personId,
                fullName: r.fullName,
                from: r.fromClassName,
              })),
          },
          reason: dto.reason ?? null,
          ipAddress,
        }),
      );

      return out;
    });

    return {
      className: classGroup.name,
      effectiveFrom,
      results,
    };
  }

  // ───────────────────────────────────────────────────────────────
  //  TAKING SOMEBODY OFF THE ROSTER
  // ───────────────────────────────────────────────────────────────

  /**
   * The ordinary "xóa": the child leaves, and everything they did stays.
   *
   * Their enrolments close on a date, their person row goes INACTIVE, and
   * from that Sunday on they are not on any roster. Nothing is destroyed —
   * the sheets that name them, their scores and their notes are all exactly
   * where they were, which is what makes this reversible.
   *
   * `effectiveTo` DEFAULTS TO TODAY BUT IS USUALLY IN THE PAST: "em nghỉ từ
   * tháng 11" is entered in January. Closing it today instead would count
   * two months of absences against a child who had already left.
   */
  async archive(
    user: JwtPayload,
    personId: string,
    dto: ArchivePersonDto,
    ipAddress: string | null,
  ): Promise<RemovePersonResult> {
    this.assertAdmin(user);

    const person = await this.requirePerson(personId);
    const effectiveTo = dto.effectiveTo ?? SessionsService.today();

    const closed = await this.dataSource.transaction(async (m) => {
      const open = await m.find(Enrollment, {
        where: {
          personId,
          role: EnrollmentRole.STUDENT,
          status: EnrollmentStatus.ENROLLED,
        },
      });

      for (const row of open) {
        row.status = EnrollmentStatus.DROPPED_OUT;
        // Never before the day it opened: a window that ends before it began
        // is a row every date comparison in the app reads as "not enrolled,
        // ever", which would erase them from the sheets they DID sit.
        row.effectiveTo = maxDate(row.effectiveFrom, effectiveTo);
        row.reason = dto.reason;
        await m.save(row);
      }

      await m.update(Person, personId, { status: PersonStatus.INACTIVE });

      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'student.archive',
          entity: 'persons',
          entityId: personId,
          before: { status: person.status },
          after: {
            status: PersonStatus.INACTIVE,
            effectiveTo,
            enrolmentsClosed: open.length,
          },
          reason: dto.reason,
          ipAddress,
        }),
      );

      return open.length;
    });

    return {
      personId,
      fullName: person.fullName,
      deleted: false,
      enrolmentsClosed: closed,
      accountDisabled: false,
    };
  }

  /** Back onto the register. The enrolment is NOT reopened — see below. */
  async restore(
    user: JwtPayload,
    personId: string,
    ipAddress: string | null,
  ): Promise<RemovePersonResult> {
    this.assertAdmin(user);
    const person = await this.requirePerson(personId);

    await this.dataSource.transaction(async (m) => {
      await m.update(Person, personId, { status: PersonStatus.ACTIVE });
      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'student.restore',
          entity: 'persons',
          entityId: personId,
          before: { status: person.status },
          after: { status: PersonStatus.ACTIVE },
          reason: null,
          ipAddress,
        }),
      );
    });

    /*
      THE CLASS IS NOT PUT BACK, deliberately. Undoing the archive restores
      the PERSON; which class they rejoin and from what date is a separate
      decision, and guessing it would silently backdate a child into weeks of
      absences they were never expected at. The screen sends them to xếp lớp
      next, which is one tap and says what date it is using.
    */
    return {
      personId,
      fullName: person.fullName,
      deleted: false,
      enrolmentsClosed: 0,
      accountDisabled: false,
    };
  }

  /**
   * The hard delete — and it exists for exactly one situation: a row typed in
   * by mistake, with nothing behind it yet.
   *
   * PersonHistoryService decides, not the admin's confidence and not a
   * second confirmation dialog. If anything at all has been recorded against
   * this child, the refusal names it and points at the archive.
   */
  async remove(
    user: JwtPayload,
    personId: string,
    ipAddress: string | null,
  ): Promise<RemovePersonResult> {
    this.assertAdmin(user);

    const person = await this.requirePerson(personId);
    const history = await this.history.describeHistory(personId);
    if (history.length > 0) {
      throw new ConflictException(
        `Không xóa hẳn được: hồ sơ này đã có ${history.join(', ')}. Hãy dùng "Cho nghỉ học" để giữ lại lịch sử.`,
      );
    }

    await this.dataSource.transaction(async (m) => {
      await m.delete(Enrollment, { personId });
      await m.delete(StudentProfile, { personId });
      await m.delete(Person, { id: personId });

      /*
        The audit row OUTLIVES the person it is about — AuditLog.entityId is
        a plain varchar with no foreign key, precisely so that "ai xóa hồ sơ
        em X" has an answer after em X is gone. It carries the name, because
        an id nobody can look up any more answers nothing.
      */
      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'student.delete',
          entity: 'persons',
          entityId: personId,
          before: {
            saintName: person.saintName,
            fullName: person.fullName,
            publicCode: person.publicCode,
          },
          after: null,
          reason: 'Xóa hẳn hồ sơ chưa có dữ liệu',
          ipAddress,
        }),
      );
    });

    return {
      personId,
      fullName: person.fullName,
      deleted: true,
      enrolmentsClosed: 0,
      accountDisabled: false,
    };
  }

  // ───────────────────────────────────────────────────────────────
  //  SHARED
  // ───────────────────────────────────────────────────────────────

  private assertAdmin(user: JwtPayload): void {
    if (user.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Chỉ Admin được thêm, xếp lớp hoặc cho nghỉ học viên',
      );
    }
  }

  private async requirePerson(personId: string): Promise<Person> {
    const person = await this.persons.findOne({ where: { id: personId } });
    if (!person) throw new NotFoundException('Không tìm thấy học viên');
    return person;
  }

  /**
   * The class, and the year is whatever the class says it is.
   *
   * NOT "a class of the current year". A class row already names its academic
   * year; re-deriving it from the current-year flag would be a second answer
   * to the same question, and the two would disagree the moment an admin
   * prepares next September's classes before switching over.
   */
  private async requireClass(classGroupId: string): Promise<ClassGroup> {
    const classGroup = await this.classGroups.findOne({
      where: { id: classGroupId },
    });
    if (!classGroup) throw new NotFoundException('Không tìm thấy lớp này');
    return classGroup;
  }

  private async requireYear(academicYearId: string): Promise<AcademicYear> {
    const year = await this.years.findOne({ where: { id: academicYearId } });
    if (!year) {
      throw new NotFoundException('Lớp này không thuộc niên khóa nào');
    }
    return year;
  }

  /**
   * A date inside the academic year, defaulting to today.
   *
   * Clamped to the year's start rather than rejected: xếp lớp done in
   * September for a year that began in August is the ordinary case, and an
   * enrolment starting before its own academic year is a window every
   * date-scoped query in the app would read strangely.
   */
  private startDateWithin(year: AcademicYear, wanted: string | null): string {
    const date = wanted ?? SessionsService.today();
    if (date < year.startDate) return year.startDate;
    if (date > year.endDate) {
      throw new BadRequestException(
        `Ngày ${date} nằm ngoài niên khóa ${year.name}`,
      );
    }
    return date;
  }
}
