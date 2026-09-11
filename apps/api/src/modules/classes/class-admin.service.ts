import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  EnrollmentRole,
  EnrollmentStatus,
  UserRole,
  type CreateClassDto,
  type DivisionSummary,
  type ManagedClass,
  type ManagedClassList,
  type UpdateClassDto,
} from '@benhai/shared';
import { AuditLog } from '../../entities/audit-log.entity';
import { ClassGroup } from '../../entities/class-group.entity';
import { Division } from '../../entities/division.entity';
import { AcademicYearsService } from '../academic-years/academic-years.service';
import type { JwtPayload } from '../auth/jwt-payload';

/**
 * ════════════════════════════════════════════════════════════════
 *  LẬP LỚP — THE STEP THE APP HAD NO DOOR FOR
 * ════════════════════════════════════════════════════════════════
 *
 * Classes belong to one academic year each, so every September needs a new
 * set of them — and the only thing that could ever create one was the seed
 * script. A parish could create next year, draw its calendar and enrol its
 * children, and then had nowhere to put any of them.
 *
 * WHY THIS IS A SEPARATE SERVICE FROM ClassesService. That one answers
 * "which classes may I open on Sunday" — scoped per caller, current year,
 * read only, called by the attendance screen on every load. This one answers
 * "what classes does this year have" for the two people who run the register,
 * and it writes. Putting a write path into the service the attendance screen
 * leans on is how a scoping bug becomes a data bug.
 *
 * THE YEAR IS ALWAYS NAMED, never inferred from `is_current`. September's
 * classes are built in August, BEFORE the new year becomes current; a create
 * that quietly used "whichever year is running" would file every one of them
 * in the year that is finishing.
 */
@Injectable()
export class ClassAdminService {
  constructor(
    @InjectRepository(ClassGroup)
    private readonly classes: Repository<ClassGroup>,
    @InjectRepository(Division)
    private readonly divisions: Repository<Division>,
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
    private readonly years: AcademicYearsService,
    private readonly dataSource: DataSource,
  ) {}

  // ───────────────────────────────────────────────────────────────
  //  READING
  // ───────────────────────────────────────────────────────────────

  /**
   * Every class of one year, with who is posted to it.
   *
   * THE CATECHIST NAMES COME BACK IN THE SAME QUERY. "Which class has nobody
   * on it" is the single most useful thing this list can tell an admin in
   * August, and a screen that had to ask once per class would either not ask
   * or would ask thirty times.
   */
  async list(
    user: JwtPayload,
    academicYearId?: string | null,
  ): Promise<ManagedClassList> {
    const year = await this.years.resolveReadable(user, academicYearId);

    const rows = await this.dataSource
      .createQueryBuilder()
      .from('class_groups', 'c')
      .innerJoin('divisions', 'd', 'd.id = c.division_id')
      .select([
        'c.id AS "classGroupId"',
        'c.name AS "name"',
        'c.display_order AS "displayOrder"',
        'd.id AS "divisionId"',
        'd.name AS "divisionName"',
        'd.display_order AS "divisionOrder"',
      ])
      .addSelect(
        `(SELECT COUNT(*) FROM enrollments e
            WHERE e.class_group_id = c.id
              AND e.academic_year_id = c.academic_year_id
              AND e.role = '${EnrollmentRole.STUDENT}'
              AND e.status = '${EnrollmentStatus.ENROLLED}'
              AND (e.effective_to IS NULL OR e.effective_to >= CURRENT_DATE))`,
        'studentCount',
      )
      /*
        The names, aggregated in SQL. `saint_name` and `full_name` are joined
        with a space here rather than in React so that the sort is done on the
        value the screen actually shows.
      */
      .addSelect(
        `(SELECT COALESCE(ARRAY_AGG(TRIM(COALESCE(p.saint_name, '') || ' ' || p.full_name)
                                    ORDER BY e.is_primary DESC, p.full_name), '{}'::text[])
            FROM enrollments e
            JOIN persons p ON p.id = e.person_id
           WHERE e.class_group_id = c.id
             AND e.academic_year_id = c.academic_year_id
             AND e.role IN ('${EnrollmentRole.HUYNH_TRUONG}', '${EnrollmentRole.DU_TRUONG}')
             AND e.status = '${EnrollmentStatus.ENROLLED}'
             AND (e.effective_to IS NULL OR e.effective_to >= CURRENT_DATE))`,
        'catechistNames',
      )
      /*
        DELETABLE MEANS "NOTHING HAS EVER HUNG OFF THIS".

        Not "no current enrolment" — EVER, including a child who left in
        November and every attendance sheet. A class with one October sheet in
        it is the reason that month can be explained at all. See ManagedClass.
      */
      .addSelect(
        `NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.class_group_id = c.id)
         AND NOT EXISTS (SELECT 1 FROM attendance_sheets sh WHERE sh.class_group_id = c.id)`,
        'deletable',
      )
      .where('c.academic_year_id = :yearId', { yearId: year.id })
      .orderBy('d.display_order', 'ASC')
      .addOrderBy('c.display_order', 'ASC')
      .addOrderBy('c.name', 'ASC')
      .getRawMany<{
        classGroupId: string;
        name: string;
        displayOrder: number;
        divisionId: string;
        divisionName: string;
        studentCount: string;
        catechistNames: string[];
        deletable: boolean;
      }>();

    const classes: ManagedClass[] = rows.map((r) => ({
      classGroupId: r.classGroupId,
      academicYearId: year.id,
      name: r.name,
      divisionId: r.divisionId,
      divisionName: r.divisionName,
      displayOrder: Number(r.displayOrder),
      studentCount: Number(r.studentCount),
      catechistCount: r.catechistNames.length,
      catechistNames: r.catechistNames,
      deletable: r.deletable,
    }));

    return {
      academicYearId: year.id,
      academicYearName: year.name,
      isCurrentYear: year.isCurrent,
      closedAt: year.closedAt?.toISOString() ?? null,
      divisions: await this.listDivisions(),
      classes,
    };
  }

  /** The ngành, in the order they are always read. Seeded by migration. */
  async listDivisions(): Promise<DivisionSummary[]> {
    const rows = await this.divisions.find({
      order: { displayOrder: 'ASC', name: 'ASC' },
    });
    return rows.map((d) => ({
      divisionId: d.id,
      name: d.name,
      displayOrder: d.displayOrder,
    }));
  }

  // ───────────────────────────────────────────────────────────────
  //  WRITING
  // ───────────────────────────────────────────────────────────────

  /** A new class. ADMIN only, audited. */
  async create(
    user: JwtPayload,
    dto: CreateClassDto,
    ipAddress: string | null,
  ): Promise<ManagedClass> {
    this.assertAdmin(user);
    // A closed year's classes are as fixed as its register.
    await this.years.assertOpen(dto.academicYearId);
    const division = await this.requireDivision(dto.divisionId);
    await this.assertNameFree(dto.academicYearId, dto.name, null);

    const saved = await this.dataSource.transaction(async (m) => {
      /*
        At the end of its ngành unless told otherwise. "Thêm một lớp nữa"
        means after the ones already there every single time, and defaulting
        to 0 would put each new class at the top of the list.
      */
      const displayOrder =
        dto.displayOrder ??
        (await this.nextOrder(m, dto.academicYearId, division.id));

      const created = await m.save(
        m.create(ClassGroup, {
          academicYearId: dto.academicYearId,
          divisionId: division.id,
          name: dto.name,
          displayOrder,
        }),
      );

      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'class.create',
          entity: 'class_group',
          entityId: created.id,
          before: null,
          after: {
            name: created.name,
            divisionName: division.name,
            academicYearId: dto.academicYearId,
          },
          reason: null,
          ipAddress,
        }),
      );

      return created;
    });

    return this.oneOf(user, saved.academicYearId, saved.id);
  }

  /**
   * Rename it, or move it to another ngành. ADMIN only, audited.
   *
   * The YEAR is not editable and never will be: moving a class between years
   * would carry its enrolments, its sheets and its scores into a year they
   * did not happen in.
   */
  async update(
    user: JwtPayload,
    classGroupId: string,
    dto: UpdateClassDto,
    ipAddress: string | null,
  ): Promise<ManagedClass> {
    this.assertAdmin(user);

    const existing = await this.classes.findOne({ where: { id: classGroupId } });
    if (!existing) throw new NotFoundException('Không tìm thấy lớp');
    await this.years.assertOpen(existing.academicYearId);

    const division = await this.requireDivision(dto.divisionId);
    await this.assertNameFree(existing.academicYearId, dto.name, classGroupId);

    const before = {
      name: existing.name,
      divisionId: existing.divisionId,
      displayOrder: existing.displayOrder,
    };
    const after = {
      name: dto.name,
      divisionId: division.id,
      displayOrder: dto.displayOrder ?? existing.displayOrder,
    };

    await this.dataSource.transaction(async (m) => {
      await m.update(ClassGroup, classGroupId, after);
      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'class.update',
          entity: 'class_group',
          entityId: classGroupId,
          before,
          after,
          reason: null,
          ipAddress,
        }),
      );
    });

    return this.oneOf(user, existing.academicYearId, classGroupId);
  }

  /**
   * ════════════════════════════════════════════════════════════════
   *  THE ONLY DELETE IN THIS PART OF THE APP
   * ════════════════════════════════════════════════════════════════
   *
   * It exists for exactly one case: the row typed by mistake five minutes
   * ago. Anything that has EVER had an enrolment or an attendance sheet
   * attached is the parish register and is refused here — not hidden behind
   * a warning, refused — because a class is the thing a child's October is
   * recorded against, and no screen may offer a button that destroys it.
   *
   * The check is re-run inside the transaction rather than trusted from the
   * `deletable` flag the screen was drawn with: that flag was true when the
   * page loaded, and the enrolment that makes it false could have been
   * written by somebody else in the meantime.
   */
  async remove(
    user: JwtPayload,
    classGroupId: string,
    ipAddress: string | null,
  ): Promise<{ classGroupId: string }> {
    this.assertAdmin(user);

    const existing = await this.classes.findOne({ where: { id: classGroupId } });
    if (!existing) throw new NotFoundException('Không tìm thấy lớp');
    await this.years.assertOpen(existing.academicYearId);

    await this.dataSource.transaction(async (m) => {
      const rows: { used: boolean }[] = await m.query(
        `SELECT (EXISTS (SELECT 1 FROM enrollments WHERE class_group_id = $1)
              OR EXISTS (SELECT 1 FROM attendance_sheets WHERE class_group_id = $1)) AS used`,
        [classGroupId],
      );
      if (rows[0].used) {
        throw new ConflictException(
          `Lớp ${existing.name} đã có ghi danh hoặc bảng điểm danh — không xóa được. Đây là sổ sách của giáo xứ.`,
        );
      }

      await m.delete(ClassGroup, classGroupId);
      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'class.delete',
          entity: 'class_group',
          entityId: classGroupId,
          before: {
            name: existing.name,
            divisionId: existing.divisionId,
            academicYearId: existing.academicYearId,
          },
          after: null,
          reason: null,
          ipAddress,
        }),
      );
    });

    return { classGroupId };
  }

  // ───────────────────────────────────────────────────────────────
  //  PLUMBING
  // ───────────────────────────────────────────────────────────────

  /**
   * Re-read through `list` so a write's response can never disagree with the
   * list the screen refreshes into — the counts and the `deletable` flag are
   * computed in one place only.
   */
  private async oneOf(
    user: JwtPayload,
    academicYearId: string,
    classGroupId: string,
  ): Promise<ManagedClass> {
    const all = await this.list(user, academicYearId);
    const found = all.classes.find((c) => c.classGroupId === classGroupId);
    if (!found) throw new NotFoundException('Không tìm thấy lớp');
    return found;
  }

  /**
   * The unique index on (academic_year_id, name) is the real guard; this is
   * the readable error. Two classes called "Thiếu Nhi 1" in one year is not
   * something anybody could untangle afterwards — every roster, sheet and
   * score would be split between them.
   */
  private async assertNameFree(
    academicYearId: string,
    name: string,
    exceptId: string | null,
  ): Promise<void> {
    const clash = await this.classes.findOne({
      where: { academicYearId, name },
    });
    if (clash && clash.id !== exceptId) {
      throw new ConflictException(`Niên khóa này đã có lớp "${name}"`);
    }
  }

  private async requireDivision(divisionId: string): Promise<Division> {
    const division = await this.divisions.findOne({ where: { id: divisionId } });
    if (!division) throw new NotFoundException('Không tìm thấy ngành');
    return division;
  }

  /** One past the last class of that ngành in that year. */
  private async nextOrder(
    m: EntityManager,
    academicYearId: string,
    divisionId: string,
  ): Promise<number> {
    const rows: { next: string }[] = await m.query(
      `SELECT COALESCE(MAX(display_order), 0) + 1 AS next
         FROM class_groups
        WHERE academic_year_id = $1 AND division_id = $2`,
      [academicYearId, divisionId],
    );
    return Number(rows[0].next);
  }

  /**
   * ADMIN, not ADMIN/MANAGER. Creating a class is the same kind of act as
   * creating the year it belongs to — it decides the shape of the register —
   * and the permission table says so. MANAGER still READS this list: knowing
   * which class has no huynh trưởng is academic-board work.
   */
  private assertAdmin(user: JwtPayload): void {
    if (user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Chỉ Admin được lập lớp');
    }
  }
}
