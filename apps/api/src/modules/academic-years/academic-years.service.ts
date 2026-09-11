import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import {
  SessionType,
  SheetStatus,
  UserRole,
  type AcademicYearSummary,
  type CreateAcademicYearDto,
  type ReopenAcademicYearDto,
  type UpdateAcademicYearDto,
} from '@benhai/shared';
import { AcademicYear } from '../../entities/academic-year.entity';
import { AttendanceSetting } from '../../entities/attendance-setting.entity';
import { AuditLog } from '../../entities/audit-log.entity';
import { AttendanceSheet } from '../../entities/attendance-sheet.entity';
import { ClassScopeService } from '../access/class-scope.service';
import type { JwtPayload } from '../auth/jwt-payload';
import { weekdayOf } from './year-calendar';
import { assertYearOpen, YearCalendarService } from './year-calendar.service';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE ACADEMIC YEAR, AS SOMETHING THE PARISH CAN ACTUALLY MANAGE
 * ════════════════════════════════════════════════════════════════
 *
 * The year is the spine of the schema — every class, enrolment, session and
 * score hangs off one — and the only thing that could ever create one was a
 * seed script. A parish reaching its second September therefore had one
 * option: keep pushing the first year's end date out. That is exactly what
 * had happened here, and it is why the weekly review handed a catechist every
 * Sunday since the app was installed: they were all in the same "year".
 *
 * THE YEAR OWNS ITS WEEKS. Creating one used to be a name and two rough
 * dates, with the calendar built afterwards on a separate screen — two
 * visits, and whatever happened in between. A niên khóa with no Sundays in it
 * looked perfectly healthy in a list right up to the Sunday morning when the
 * whole parish was told there is no session. Now `create` writes the calendar
 * in the same transaction, and the year cannot exist without it.
 *
 * WHAT IS FIXED, AND WHAT STAYS OPEN:
 *
 *   `startDate` / `endDate` / `sessionWeekday` — tuần bắt đầu, tuần kết thúc,
 *   thứ trong tuần. Stated once, never editable. They are the shape of the
 *   year; moving them after classes have been marking attendance would add or
 *   drop weeks from every child's denominator without anyone asking.
 *
 *   Tuần nghỉ — editable for as long as the year is open, through
 *   YearCalendarService. Tết is known in June; a flood is not.
 *
 * FOUR RULES, AND THEY ARE THE WHOLE SERVICE:
 *
 *  1. EXACTLY ONE CURRENT YEAR. Switching is a single transaction that clears
 *     the flag everywhere else first. `SessionsService.currentYear()` is
 *     leaned on by every screen in the app; two rows with isCurrent would make
 *     it return whichever one the database felt like that morning.
 *
 *  2. YEARS ARE NEVER DELETED. There is no delete endpoint and there will not
 *     be one. A year is the parent of every attendance record it contains —
 *     removing one is removing the register.
 *
 *  3. A CLOSED YEAR IS AN ARCHIVE. `close` locks every sheet still open in it
 *     and freezes it: no attendance, no override, no calendar edit. It stays
 *     entirely readable, which is the point of keeping it.
 *
 *  4. CLOSING IS REVERSIBLE, WITH A REASON. It is one tap and it is the most
 *     final thing here; a parish that closes May's year with one class's
 *     sheets unsubmitted must not need a database console on a Sunday.
 */
@Injectable()
export class AcademicYearsService {
  constructor(
    @InjectRepository(AcademicYear)
    private readonly years: Repository<AcademicYear>,
    @InjectRepository(AttendanceSetting)
    private readonly settings: Repository<AttendanceSetting>,
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
    private readonly scope: ClassScopeService,
    private readonly calendar: YearCalendarService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * The years this caller may look at, newest first.
   *
   * A CATECHIST gets exactly one row: the current year. Filtered HERE rather
   * than in the screen — a list that arrived complete and was trimmed by
   * React would still have travelled, and "the names of the years" is not the
   * hill to be sloppy on when every other read in this app is scoped in SQL.
   */
  async list(user: JwtPayload): Promise<AcademicYearSummary[]> {
    const qb = this.dataSource
      .createQueryBuilder()
      .from('academic_years', 'y')
      .select([
        'y.id AS "academicYearId"',
        'y.name AS "name"',
        // to_char, not the bare column: node-postgres hands a `date` back as a
        // JS Date at local midnight, which serialises a day early in UTC.
        `to_char(y.start_date, 'YYYY-MM-DD') AS "startDate"`,
        `to_char(y.end_date, 'YYYY-MM-DD') AS "endDate"`,
        'y.session_weekday AS "sessionWeekday"',
        'y.is_current AS "isCurrent"',
        'y.closed_at AS "closedAt"',
        'y.term1_closed_at AS "term1ClosedAt"',
        'y.term2_closed_at AS "term2ClosedAt"',
      ])
      .addSelect(
        `(SELECT COUNT(*) FROM study_sessions s WHERE s.academic_year_id = y.id)`,
        'sessionCount',
      )
      .addSelect(
        `(SELECT COUNT(*) FROM study_sessions s
            WHERE s.academic_year_id = y.id AND s.session_type = '${SessionType.CANCELLED}')`,
        'cancelledCount',
      )
      .addSelect(
        `(SELECT COUNT(*) FROM class_groups c WHERE c.academic_year_id = y.id)`,
        'classCount',
      )
      .orderBy('y.start_date', 'DESC');

    if (!this.scope.canReadPastYears(user)) {
      qb.where('y.is_current = true');
    }

    const rows = await qb.getRawMany<{
      academicYearId: string;
      name: string;
      startDate: string;
      endDate: string;
      sessionWeekday: number;
      isCurrent: boolean;
      closedAt: Date | null;
      term1ClosedAt: Date | null;
      term2ClosedAt: Date | null;
      sessionCount: string;
      cancelledCount: string;
      classCount: string;
    }>();

    return rows.map((r) => ({
      academicYearId: r.academicYearId,
      name: r.name,
      startDate: r.startDate,
      endDate: r.endDate,
      sessionWeekday: Number(r.sessionWeekday),
      isCurrent: r.isCurrent,
      closedAt: r.closedAt?.toISOString() ?? null,
      sessionCount: Number(r.sessionCount),
      cancelledCount: Number(r.cancelledCount),
      // Computed here rather than in a React component: it is the
      // denominator of every attendance score in the year, and two places
      // deriving it is one place too many.
      countedWeeks: Number(r.sessionCount) - Number(r.cancelledCount),
      classCount: Number(r.classCount),
      term1ClosedAt: r.term1ClosedAt?.toISOString() ?? null,
      term2ClosedAt: r.term2ClosedAt?.toISOString() ?? null,
    }));
  }

  /**
   * Resolve a year the caller named, or the current one when they named none.
   *
   * The single place the year-visibility rule is applied to a request, so a
   * new screen that takes an academicYearId cannot forget it.
   */
  async resolveReadable(
    user: JwtPayload,
    academicYearId?: string | null,
  ): Promise<AcademicYear> {
    if (!academicYearId) return this.requireCurrent();

    const year = await this.years.findOne({ where: { id: academicYearId } });
    if (!year) throw new NotFoundException('Không tìm thấy niên khóa');
    this.scope.assertCanReadYear(user, year);
    return year;
  }

  async requireCurrent(): Promise<AcademicYear> {
    const year = await this.years.findOne({ where: { isCurrent: true } });
    if (!year) {
      throw new NotFoundException(
        'Chưa có niên khóa hiện hành. Admin cần tạo và đánh dấu niên khóa trước.',
      );
    }
    return year;
  }

  /**
   * ════════════════════════════════════════════════════════════════
   *  A NEW YEAR — AND EVERY WEEK OF IT, IN ONE TRANSACTION
   * ════════════════════════════════════════════════════════════════
   *
   * ADMIN only. Three things are written together and a failure in any of
   * them writes none of the others:
   *
   *  1. THE YEAR. `startDate` and `endDate` are the FIRST and LAST WEEK, and
   *     the weekday is read off the start date — the admin picks a date, not
   *     a date and a separate "học vào thứ mấy" that could contradict it.
   *
   *  2. ITS ATTENDANCE SETTING, copied from the current year rather than
   *     defaulted. Without one, session creation fails with "niên khóa chưa
   *     có cấu hình điểm danh" — an error about a table. Copying keeps the
   *     parish's actual start time and grace period, which is very nearly
   *     always what the new year wants.
   *
   *  3. ITS CALENDAR. Every week, including the ones already declared off.
   *     This is the change: the year and its weeks are the same act, so a
   *     niên khóa can no longer sit in a list looking healthy with no Sundays
   *     in it.
   *
   * It is NOT made current. Creating next year in June and switching to it in
   * September are two decisions, months apart, and rolling them into one
   * would move every screen in the parish the moment somebody typed a name.
   */
  async create(
    user: JwtPayload,
    dto: CreateAcademicYearDto,
    ipAddress: string | null,
  ): Promise<AcademicYearSummary> {
    this.assertAdmin(user);

    const clash = await this.years.findOne({ where: { name: dto.name } });
    if (clash) {
      throw new ConflictException(`Niên khóa "${dto.name}" đã tồn tại`);
    }

    const template = await this.years.findOne({ where: { isCurrent: true } });
    const source = template
      ? await this.settings.findOne({
          where: { academicYearId: template.id },
        })
      : null;

    const saved = await this.dataSource.transaction(async (m) => {
      const year = await m.save(
        m.create(AcademicYear, {
          name: dto.name,
          startDate: dto.startDate,
          endDate: dto.endDate,
          // Read off the start date, never asked for separately. See the DTO.
          sessionWeekday: weekdayOf(dto.startDate),
          isCurrent: false,
          closedAt: null,
          closedById: null,
        }),
      );

      const setting = await m.save(
        m.create(AttendanceSetting, {
          academicYearId: year.id,
          defaultStartTime: source?.defaultStartTime ?? '08:00',
          onTimeMinutes: source?.onTimeMinutes ?? 15,
          qrWindowMinutes: source?.qrWindowMinutes ?? 15,
          lockWeekday: source?.lockWeekday ?? 6,
          lockTime: source?.lockTime ?? '23:59',
        }),
      );

      const built = await this.calendar.materialise(m, year, setting, dto.skips);

      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'academic_year.create',
          entity: 'academic_year',
          entityId: year.id,
          before: null,
          after: {
            name: dto.name,
            startDate: dto.startDate,
            endDate: dto.endDate,
            sessionWeekday: year.sessionWeekday,
            weeks: built.created,
            weeksOff: built.off,
            skips: dto.skips,
          },
          reason: null,
          ipAddress,
        }),
      );

      return year;
    });

    return this.summaryOf(saved.id);
  }

  /**
   * THE NAME, and only the name. ADMIN only, audited.
   *
   * The dates used to be editable here and cannot be any more: they are the
   * first and last WEEK of the year now, and every week between them is a row
   * that classes mark attendance against. Editing them from here would either
   * orphan weeks or invent them, silently, inside a request whose visible
   * subject is a typo in "2025-2026".
   *
   * A parish that genuinely needs a different range creates the year again
   * with the right dates. That is deliberately more work than fixing a name:
   * it is a different year.
   */
  async update(
    user: JwtPayload,
    academicYearId: string,
    dto: UpdateAcademicYearDto,
    ipAddress: string | null,
  ): Promise<AcademicYearSummary> {
    this.assertAdmin(user);

    const year = await this.years.findOne({ where: { id: academicYearId } });
    if (!year) throw new NotFoundException('Không tìm thấy niên khóa');

    const clash = await this.years.findOne({ where: { name: dto.name } });
    if (clash && clash.id !== academicYearId) {
      throw new ConflictException(`Niên khóa "${dto.name}" đã tồn tại`);
    }

    await this.dataSource.transaction(async (m) => {
      await m.update(AcademicYear, academicYearId, { name: dto.name });
      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'academic_year.update',
          entity: 'academic_year',
          entityId: academicYearId,
          before: { name: year.name },
          after: { name: dto.name },
          reason: null,
          ipAddress,
        }),
      );
    });

    return this.summaryOf(academicYearId);
  }

  // ───────────────────────────────────────────────────────────────
  //  ĐÓNG NIÊN KHÓA — THE REGISTER GOES INTO THE ARCHIVE
  // ───────────────────────────────────────────────────────────────

  /**
   * ════════════════════════════════════════════════════════════════
   *  CLOSING A YEAR
   * ════════════════════════════════════════════════════════════════
   *
   * The end of the year is a real event, and it needs a real act — otherwise
   * "last year" is just a year nobody happens to be looking at, still fully
   * writable, one mistyped academicYearId away from a correction landing in
   * the wrong September.
   *
   * TWO THINGS HAPPEN, IN ONE TRANSACTION:
   *
   *  1. EVERY SHEET STILL OPEN OR SUBMITTED IS LOCKED. That is what
   *     "hồ sơ điểm danh được lưu trữ" means in this schema — the sheet
   *     lifecycle already has LOCKED as its terminal state, and closing the
   *     year simply carries the whole register to it at once.
   *
   *     `autoLocked` IS NOT SET. The flag means "locked holding the
   *     untrustworthy all-absent default because nobody submitted", and it is
   *     what the report to the academic board keys off. A sheet locked by the
   *     year ending is a different event, and blurring the two would put junk
   *     data and finished work in the same bucket. `lockedAt` records when.
   *
   *  2. THE YEAR IS STAMPED. From then on `assertYearOpen` refuses every
   *     write that could reach into it: attendance, admin override, the weeks
   *     off, a one-off session edit.
   *
   * IT MAY STILL BE THE CURRENT YEAR. A parish finishes in May and does not
   * create September's year until August; forcing the current flag off here
   * would leave every screen in the app saying there is no academic year for
   * the whole summer.
   */
  async close(
    user: JwtPayload,
    academicYearId: string,
    ipAddress: string | null,
  ): Promise<AcademicYearSummary> {
    this.assertAdmin(user);

    const year = await this.years.findOne({ where: { id: academicYearId } });
    if (!year) throw new NotFoundException('Không tìm thấy niên khóa');
    if (year.closedAt) {
      throw new ConflictException(`Niên khóa ${year.name} đã đóng trước đó`);
    }

    const now = new Date();
    let lockedSheets = 0;

    await this.dataSource.transaction(async (m) => {
      /*
        Written as one UPDATE joined through the sessions of this year rather
        than a loop over sheets: a full year is a few thousand rows, and
        "archive the register" must be one atomic statement, not three
        thousand chances to fail halfway.
      */
      const result = await m
        .createQueryBuilder()
        .update(AttendanceSheet)
        .set({ status: SheetStatus.LOCKED, lockedAt: now })
        .where(
          `status != :locked AND session_id IN (
             SELECT s.id FROM study_sessions s WHERE s.academic_year_id = :yearId
           )`,
          { locked: SheetStatus.LOCKED, yearId: academicYearId },
        )
        .execute();
      lockedSheets = result.affected ?? 0;

      await m.update(AcademicYear, academicYearId, {
        closedAt: now,
        closedById: user.sub,
      });

      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'academic_year.close',
          entity: 'academic_year',
          entityId: academicYearId,
          before: { name: year.name, closedAt: null },
          after: {
            name: year.name,
            closedAt: now.toISOString(),
            lockedSheets,
          },
          reason: null,
          ipAddress,
        }),
      );
    });

    return this.summaryOf(academicYearId);
  }

  /**
   * Undo it. ADMIN only, and a REASON IS MANDATORY.
   *
   * Closing is one tap and it is final in every direction that matters, so
   * there has to be a way back that is not a database console on a Sunday
   * morning. The reason is what keeps it honest: "we reopened last year" is
   * then a sentence somebody wrote down, in the same trail as every other
   * privileged write.
   *
   * IT DOES NOT UNLOCK THE SHEETS. They locked when the year closed and they
   * stay locked — most of them were past their own deadline anyway, and an
   * admin who needs to fix one uses the override, which records who and why
   * per child. Bulk-unlocking a year's register on a whim is not something
   * this app should be able to do.
   */
  async reopen(
    user: JwtPayload,
    academicYearId: string,
    dto: ReopenAcademicYearDto,
    ipAddress: string | null,
  ): Promise<AcademicYearSummary> {
    this.assertAdmin(user);

    const year = await this.years.findOne({ where: { id: academicYearId } });
    if (!year) throw new NotFoundException('Không tìm thấy niên khóa');
    if (!year.closedAt) {
      throw new ConflictException(`Niên khóa ${year.name} đang mở`);
    }
    // Read out before the closure: TypeScript cannot keep a narrowing on a
    // mutable property across a callback boundary, and neither should we.
    const wasClosedAt = year.closedAt.toISOString();

    await this.dataSource.transaction(async (m) => {
      await m.update(AcademicYear, academicYearId, {
        closedAt: null,
        closedById: null,
      });
      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'academic_year.reopen',
          entity: 'academic_year',
          entityId: academicYearId,
          before: { name: year.name, closedAt: wasClosedAt },
          after: { name: year.name, closedAt: null },
          reason: dto.reason,
          ipAddress,
        }),
      );
    });

    return this.summaryOf(academicYearId);
  }

  /**
   * "May this year be written to?" — asked by every service that writes
   * something hanging off a year: attendance, the override, the calendar, a
   * one-off session edit.
   *
   * It returns the year so the caller gets its lookup for free, and it throws
   * the same sentence everywhere, which is how "đã đóng" reads as one rule
   * rather than four screens disagreeing about what closing meant.
   */
  /**
   * The QUESTION form of `assertOpen`, for the one caller that needs an
   * answer rather than a refusal: opening a sheet in a closed year hands back
   * the sheet if it exists, and only refuses to create a new one.
   */
  async isClosed(academicYearId: string): Promise<boolean> {
    const year = await this.years.findOne({ where: { id: academicYearId } });
    if (!year) throw new NotFoundException('Không tìm thấy niên khóa');
    return year.closedAt !== null;
  }

  async assertOpen(academicYearId: string): Promise<AcademicYear> {
    const year = await this.years.findOne({ where: { id: academicYearId } });
    if (!year) throw new NotFoundException('Không tìm thấy niên khóa');
    assertYearOpen(year);
    return year;
  }

  /**
   * ════════════════════════════════════════════════════════════════
   *  SWITCHING THE CURRENT YEAR — THE BIGGEST SINGLE WRITE IN THE APP
   * ════════════════════════════════════════════════════════════════
   *
   * Every screen resolves "this year" on every request, so this one UPDATE
   * moves the class list, the attendance sheet, the roster, the scores and
   * what a catechist is allowed to see, all at once, for everybody.
   *
   * ONE TRANSACTION, CLEAR-THEN-SET. Setting the new flag before clearing the
   * old one leaves a window in which two years are current, and a request
   * landing inside it gets whichever row Postgres returned first.
   *
   * It does NOT refuse a year with no calendar or no classes. That is a real
   * mistake to make and the screen warns about it loudly — but a parish
   * switching over on the Saturday before term, intending to build the
   * calendar that evening, is doing something legitimate, and a server that
   * knew better than them would simply be in the way.
   */
  async setCurrent(
    user: JwtPayload,
    academicYearId: string,
    ipAddress: string | null,
  ): Promise<AcademicYearSummary> {
    this.assertAdmin(user);

    const year = await this.years.findOne({ where: { id: academicYearId } });
    if (!year) throw new NotFoundException('Không tìm thấy niên khóa');
    if (year.isCurrent) return this.summaryOf(academicYearId);
    /*
      A closed year may STAY current (that is how the summer works — see
      `close`), but moving the parish ONTO one is a different thing entirely:
      every catechist would land on a register that refuses every write, with
      no way to mark the Sunday in front of them.
    */
    assertYearOpen(year);

    const previous = await this.years.findOne({ where: { isCurrent: true } });

    await this.dataSource.transaction(async (m) => {
      await m.update(AcademicYear, { isCurrent: true }, { isCurrent: false });
      await m.update(AcademicYear, academicYearId, { isCurrent: true });
      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'academic_year.set_current',
          entity: 'academic_year',
          entityId: academicYearId,
          before: previous
            ? { academicYearId: previous.id, name: previous.name }
            : null,
          after: { academicYearId: year.id, name: year.name },
          reason: null,
          ipAddress,
        }),
      );
    });

    return this.summaryOf(academicYearId);
  }

  private assertAdmin(user: JwtPayload): void {
    if (user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Chỉ Admin được quản lý niên khóa');
    }
  }

  /** Re-read through `list` so a response can never disagree with the list. */
  private async summaryOf(academicYearId: string): Promise<AcademicYearSummary> {
    const all = await this.list({ role: UserRole.ADMIN } as JwtPayload);
    const found = all.find((y) => y.academicYearId === academicYearId);
    if (!found) throw new NotFoundException('Không tìm thấy niên khóa');
    return found;
  }
}
