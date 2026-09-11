import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EnrollmentRole, EnrollmentStatus, UserRole } from '@benhai/shared';
import { Enrollment } from '../../entities/enrollment.entity';
import type { JwtPayload } from '../auth/jwt-payload';

const CATECHIST_ROLES = [
  EnrollmentRole.HUYNH_TRUONG,
  EnrollmentRole.DU_TRUONG,
];

/**
 * ════════════════════════════════════════════════════════════════
 *  WHERE "WHICH CLASS?" IS ANSWERED — ALWAYS FROM THE DATABASE
 * ════════════════════════════════════════════════════════════════
 *
 * The one authorization question that actually matters here is not "is this
 * person logged in" but "is this catechist responsible for THIS class, in the
 * CURRENT academic year". That is a fact about the Enrollment table and it
 * changes during the year, so it is resolved per request — never cached into
 * a token that lives for 90 days.
 *
 * Three conditions, not one, exactly as required for reading parentPhone
 * (see StudentProfile): a catechist + the same class + the current academic
 * year. Access must EXPIRE with the academic year. Checking merely "has ever
 * taught this child" would, after five years, let almost anyone read almost
 * everyone.
 */
@Injectable()
export class ClassScopeService {
  constructor(
    @InjectRepository(Enrollment)
    private readonly enrollments: Repository<Enrollment>,
  ) {}

  /** ADMIN and MANAGER act on every class; OBSERVER reads but never writes. */
  async canAccessClass(user: JwtPayload, classGroupId: string): Promise<boolean> {
    if (user.role === UserRole.ADMIN || user.role === UserRole.MANAGER) {
      return true;
    }
    if (user.role !== UserRole.CATECHIST) return false;

    // Written as a query rather than loading relations: a forgotten
    // `relations` option returns undefined without any TypeScript warning,
    // and here that would silently grant or deny access. See decision #8.
    const count = await this.enrollments
      .createQueryBuilder('e')
      .innerJoin('e.academicYear', 'y')
      .where('e.personId = :personId', { personId: user.personId })
      .andWhere('e.classGroupId = :classGroupId', { classGroupId })
      .andWhere('y.isCurrent = true')
      .andWhere('e.status = :status', { status: EnrollmentStatus.ENROLLED })
      .andWhere('e.role IN (:...roles)', { roles: CATECHIST_ROLES })
      // An assignment that has already ended must stop granting access on the
      // day it ends, not at the end of the academic year.
      .andWhere('(e.effectiveTo IS NULL OR e.effectiveTo >= CURRENT_DATE)')
      .getCount();

    return count > 0;
  }

  /**
   * READ access. Wider than write on purpose: OBSERVER (the parish priest and
   * the youth-group head) reads every class and changes nothing.
   *
   * Kept as a separate method rather than a flag on canAccessClass so that a
   * caller cannot accidentally pass the read rule where the write rule was
   * meant — the two differ by exactly one role, which is the easiest kind of
   * mistake to make and the hardest to notice.
   */
  async assertCanReadClass(user: JwtPayload, classGroupId: string): Promise<void> {
    if (user.role === UserRole.OBSERVER) return;
    await this.assertCanAccessClass(user, classGroupId);
  }

  async assertCanAccessClass(user: JwtPayload, classGroupId: string): Promise<void> {
    if (!(await this.canAccessClass(user, classGroupId))) {
      throw new ForbiddenException('Bạn không phụ trách lớp này trong niên khóa hiện hành');
    }
  }

  /**
   * ════════════════════════════════════════════════════════════════
   *  THE SECOND HALF OF "ONLY YOUR OWN CLASS"
   * ════════════════════════════════════════════════════════════════
   *
   * assertCanAccessClass answers "may you open THIS sheet". It does NOT
   * answer "may you mark THIS child" — and those are different questions,
   * because the sheet id and the student ids arrive in the same request body
   * and only the sheet id has been checked.
   *
   * Without this, a catechist who legitimately owns class 4A could push a
   * mutation naming a child from 4B: the sheet check passes, the record is
   * written against their own sheet, and a child in another class ends up
   * with attendance nobody in that class entered. The offline queue makes it
   * worse — mutations are replayed from a phone, so a stale queue from a
   * class the catechist was moved off would do it by accident, with no
   * malice involved at all.
   *
   * The roster is resolved AT THE SESSION DATE, not today: a child who left
   * in November is not on the roster for a session in December, but must
   * still be on it for the sessions in October when a manager fixes an old
   * sheet.
   */
  async resolveClassRosterIds(
    classGroupId: string,
    academicYearId: string,
    onDate: string,
  ): Promise<Set<string>> {
    const rows = await this.enrollments
      .createQueryBuilder('e')
      .select('e.person_id', 'personId')
      .where('e.classGroupId = :classGroupId', { classGroupId })
      .andWhere('e.academicYearId = :academicYearId', { academicYearId })
      .andWhere('e.role = :role', { role: EnrollmentRole.STUDENT })
      .andWhere('e.status = :status', { status: EnrollmentStatus.ENROLLED })
      .andWhere('e.effectiveFrom <= :onDate', { onDate })
      .andWhere('(e.effectiveTo IS NULL OR e.effectiveTo >= :onDate)', { onDate })
      .getRawMany<{ personId: string }>();

    return new Set(rows.map((r) => r.personId));
  }

  assertStudentsInRoster(roster: Set<string>, studentIds: string[]): void {
    const strangers = [...new Set(studentIds)].filter((id) => !roster.has(id));
    if (strangers.length > 0) {
      // Deliberately does not echo the ids back: whoever sent them is not
      // entitled to learn anything about children outside their class, not
      // even that a given id exists.
      throw new ForbiddenException(
        `Có ${strangers.length} học viên không thuộc lớp này trong buổi học đã chọn`,
      );
    }
  }

  /**
   * ════════════════════════════════════════════════════════════════
   *  WHICH ACADEMIC YEARS MAY THIS PERSON LOOK AT?
   * ════════════════════════════════════════════════════════════════
   *
   * A CATECHIST sees the CURRENT year and nothing else. They teach a class
   * that exists this year, they mark this year's attendance, and last year's
   * register belongs to a class somebody else ran — the same reasoning that
   * makes assertCanReadStudent expire with the academic year, applied to the
   * year itself.
   *
   * Everyone else — admin, the academic board, the parish priest — sees every
   * year. That is what "xem toàn bộ báo cáo" in the permission table has
   * always meant, and the priest being unable to open last year's register
   * would be a strange way to enforce a rule aimed at huynh trưởng.
   *
   * Lives HERE, next to every other "may you look at this", so a screen that
   * forgets to ask is the exception rather than the norm.
   */
  canReadPastYears(user: JwtPayload): boolean {
    return user.role !== UserRole.CATECHIST;
  }

  assertCanReadYear(user: JwtPayload, year: { isCurrent: boolean }): void {
    if (year.isCurrent || this.canReadPastYears(user)) return;
    throw new ForbiddenException(
      'Bạn chỉ xem được niên khóa hiện hành',
    );
  }

  /**
   * The classes this user may take attendance for, in the current academic
   * year. ADMIN/MANAGER/OBSERVER see every class; a catechist sees only the
   * ones they are assigned to — the same rule as canAccessClass, expressed
   * once as a list so the two can never drift apart.
   */
  async listAccessibleClassIds(user: JwtPayload): Promise<string[] | 'ALL'> {
    if (
      user.role === UserRole.ADMIN ||
      user.role === UserRole.MANAGER ||
      user.role === UserRole.OBSERVER
    ) {
      return 'ALL';
    }
    if (user.role !== UserRole.CATECHIST) return [];

    const rows = await this.enrollments
      .createQueryBuilder('e')
      .innerJoin('e.academicYear', 'y')
      .select('e.class_group_id', 'classGroupId')
      .where('e.personId = :personId', { personId: user.personId })
      .andWhere('e.classGroupId IS NOT NULL')
      .andWhere('y.isCurrent = true')
      .andWhere('e.status = :status', { status: EnrollmentStatus.ENROLLED })
      .andWhere('e.role IN (:...roles)', { roles: CATECHIST_ROLES })
      .andWhere('(e.effectiveTo IS NULL OR e.effectiveTo >= CURRENT_DATE)')
      .getRawMany<{ classGroupId: string }>();

    return rows.map((r) => r.classGroupId);
  }

  /**
   * ════════════════════════════════════════════════════════════════
   *  "MAY I LOOK THIS CHILD UP?"
   * ════════════════════════════════════════════════════════════════
   *
   * The roster screen and the profile screen ask a question the sheet-level
   * checks above cannot answer: the caller names a CHILD, not a class.
   *
   * The rule is the same one, resolved the other way round — a catechist may
   * read a child who is in one of the classes they run THIS academic year.
   * Not "has ever taught": a child moves up a class every year, and after
   * five years "has ever taught" would let most of the team read most of the
   * parish.
   */
  async assertCanReadStudent(user: JwtPayload, studentId: string): Promise<void> {
    if (await this.isCatechistOfStudent(user, studentId)) return;
    if (
      user.role === UserRole.ADMIN ||
      user.role === UserRole.MANAGER ||
      user.role === UserRole.OBSERVER
    ) {
      return;
    }
    throw new ForbiddenException(
      'Bạn chỉ xem được học viên thuộc lớp mình phụ trách trong niên khóa hiện hành',
    );
  }

  /**
   * The catechist + SAME CLASS + CURRENT YEAR test, on its own.
   *
   * Kept separate from assertCanReadStudent because the parent phone needs
   * exactly this answer and NOT the wider one: an admin passes the read
   * check, but whether they are the child's catechist is a different fact
   * and SensitiveAccessLog records the difference. Collapsing the two would
   * make every admin read look like a homeroom catechist's.
   */
  async isCatechistOfStudent(user: JwtPayload, studentId: string): Promise<boolean> {
    if (user.role !== UserRole.CATECHIST) return false;

    const classIds = await this.listAccessibleClassIds(user);
    if (!Array.isArray(classIds) || classIds.length === 0) return false;

    const count = await this.enrollments
      .createQueryBuilder('e')
      .innerJoin('e.academicYear', 'y')
      .where('e.personId = :studentId', { studentId })
      .andWhere('e.classGroupId IN (:...classIds)', { classIds })
      .andWhere('y.isCurrent = true')
      .andWhere('e.role = :role', { role: EnrollmentRole.STUDENT })
      .andWhere('e.status = :status', { status: EnrollmentStatus.ENROLLED })
      .getCount();

    return count > 0;
  }

  /**
   * Which class this child sat in ON A GIVEN DATE — the inverse of
   * resolveClassRosterIds, and it must use the same window for the same
   * reason: a manager fixing October's attendance in December needs the
   * class the child was in during OCTOBER, not the one they are in now.
   *
   * Returns null when the child was not enrolled anywhere that day, which is
   * an ordinary answer (they joined in November) and not an error.
   */
  async resolveStudentClassOnDate(
    studentId: string,
    academicYearId: string,
    onDate: string,
  ): Promise<string | null> {
    const row = await this.enrollments
      .createQueryBuilder('e')
      .select('e.class_group_id', 'classGroupId')
      .where('e.personId = :studentId', { studentId })
      .andWhere('e.academicYearId = :academicYearId', { academicYearId })
      .andWhere('e.classGroupId IS NOT NULL')
      .andWhere('e.role = :role', { role: EnrollmentRole.STUDENT })
      .andWhere('e.status = :status', { status: EnrollmentStatus.ENROLLED })
      .andWhere('e.effectiveFrom <= :onDate', { onDate })
      .andWhere('(e.effectiveTo IS NULL OR e.effectiveTo >= :onDate)', { onDate })
      .getRawOne<{ classGroupId: string }>();

    return row?.classGroupId ?? null;
  }
}
