import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { MyClassSummary } from '@benhai/shared';
import { ClassGroup } from '../../entities/class-group.entity';
import { ClassScopeService } from '../access/class-scope.service';
import { SessionsService } from '../sessions/sessions.service';
import type { JwtPayload } from '../auth/jwt-payload';

/**
 * "WHICH CLASSES MAY I SEE?" — asked by more than one screen.
 *
 * This lived inside AttendanceService while attendance was the only feature
 * that needed it. The roster screen needs exactly the same list, and a second
 * copy of this query is the kind of duplication that goes wrong quietly: the
 * day someone tightens the filter here and not there, one screen starts
 * listing classes the other refuses to open. One query, two callers.
 */
@Injectable()
export class ClassesService {
  constructor(
    @InjectRepository(ClassGroup)
    private readonly classes: Repository<ClassGroup>,
    private readonly scope: ClassScopeService,
    private readonly sessions: SessionsService,
  ) {}

  /**
   * The classes this user may open, in ONE academic year — the current one
   * unless the caller names another.
   *
   * Filtered IN SQL, not after loading: a class a catechist does not teach
   * never reaches the response at all, so there is nothing for the caller to
   * leak by rendering it.
   *
   * THE YEAR PARAMETER IS FOR READING BACK, not for taking attendance.
   * `listAccessibleClassIds` resolves a catechist's classes from THIS year's
   * enrolments, so asking it for last year would return this year's ids and
   * match nothing — which is exactly right, because a catechist may not open
   * a past year at all (ClassScopeService.assertCanReadYear). The callers
   * that pass a year are the ones whose caller already checked.
   */
  async listAccessible(
    user: JwtPayload,
    academicYearId?: string | null,
  ): Promise<MyClassSummary[]> {
    const year = academicYearId
      ? { id: academicYearId }
      : await this.sessions.currentYear();
    const accessible = await this.scope.listAccessibleClassIds(user);
    if (Array.isArray(accessible) && accessible.length === 0) return [];

    const qb = this.classes
      .createQueryBuilder('c')
      .innerJoin('c.division', 'd')
      .select([
        'c.id AS "classGroupId"',
        'c.name AS "name"',
        'd.name AS "divisionName"',
      ])
      .addSelect(
        `(SELECT COUNT(*) FROM enrollments se
           WHERE se.class_group_id = c.id
             AND se.academic_year_id = c.academic_year_id
             AND se.role = 'STUDENT'
             AND se.status = 'ENROLLED'
             AND (se.effective_to IS NULL OR se.effective_to >= CURRENT_DATE))`,
        'studentCount',
      )
      .addSelect(
        `EXISTS (SELECT 1 FROM enrollments ce
           WHERE ce.class_group_id = c.id
             AND ce.academic_year_id = c.academic_year_id
             AND ce.person_id = :personId
             AND ce.is_primary = true)`,
        'isPrimary',
      )
      .setParameter('personId', user.personId)
      .where('c.academicYearId = :yearId', { yearId: year.id })
      .orderBy('d.display_order', 'ASC')
      .addOrderBy('c.display_order', 'ASC')
      .addOrderBy('c.name', 'ASC');

    if (accessible !== 'ALL') {
      qb.andWhere('c.id IN (:...ids)', { ids: accessible });
    }

    const rows = await qb.getRawMany<{
      classGroupId: string;
      name: string;
      divisionName: string;
      studentCount: string;
      isPrimary: boolean;
    }>();

    return rows.map((r) => ({
      classGroupId: r.classGroupId,
      name: r.name,
      divisionName: r.divisionName,
      studentCount: Number(r.studentCount),
      isPrimary: r.isPrimary,
    }));
  }
}
