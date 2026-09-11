import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  SessionType,
  UserRole,
  type ScheduleSkipDto,
  type ScheduleWeekAction,
  type SessionSchedulePlan,
  type SessionScheduleStray,
  type SessionScheduleWeek,
} from '@benhai/shared';
import { AcademicYear } from '../../entities/academic-year.entity';
import { AttendanceSetting } from '../../entities/attendance-setting.entity';
import { AuditLog } from '../../entities/audit-log.entity';
import { StudySession } from '../../entities/study-session.entity';
import { SessionFactoryService } from '../sessions/session-factory.service';
import type { JwtPayload } from '../auth/jwt-payload';
import { enumerateWeekdays, MAX_WEEKS, resolveAction } from './year-calendar';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE WEEKS OF ONE YEAR — WHERE THE DENOMINATOR IS DECIDED
 * ════════════════════════════════════════════════════════════════
 *
 * Every attendance score is (points earned) / (weeks that counted). This
 * service owns the divisor, and it now sits INSIDE the academic year rather
 * than beside it: the year's own `startDate`, `endDate` and `sessionWeekday`
 * columns are the calendar, and nothing here may change them.
 *
 * WHAT THIS SERVICE IS ALLOWED TO DO, AND THE ORDER IT HAPPENS IN:
 *
 *  1. `materialise` — called ONCE, inside the transaction that creates the
 *     year, writing every week of it. A year therefore never exists without
 *     its calendar, which is the failure this restructuring removes: a niên
 *     khóa that looked healthy in a list and had no Sundays in it.
 *
 *  2. `plan` / `previewSkips` / `applySkips` — the ONE part that stays
 *     editable afterwards: which weeks are off. Tết is known in June; a
 *     flood is not, and a break declared a fortnight late used to be
 *     unfixable.
 *
 * THREE RULES HOLD IT TOGETHER:
 *
 *  1. PREVIEW AND SAVE RUN THE SAME FUNCTION (`buildPlan`). The screen that
 *     asks "are you sure" is looking at the write's actual input, including
 *     how many sheets already exist on a week about to be turned off.
 *
 *  2. NOTHING IS DELETED, EVER. A week turned off is CANCELLED. Its sheets,
 *     records and audit rows are the parish register.
 *
 *  3. THE SNAPSHOT RULE SURVIVES (README decision #3). A session's four
 *     timestamps come from SessionFactoryService once, when it is created.
 *     Turning a week off and back on NEVER recomputes them — otherwise a
 *     calendar edit in March would rewrite September's rules.
 */
@Injectable()
export class YearCalendarService {
  constructor(
    @InjectRepository(StudySession)
    private readonly sessions: Repository<StudySession>,
    @InjectRepository(AcademicYear)
    private readonly years: Repository<AcademicYear>,
    @InjectRepository(AttendanceSetting)
    private readonly settings: Repository<AttendanceSetting>,
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
    private readonly factory: SessionFactoryService,
  ) {}

  // ───────────────────────────────────────────────────────────────
  //  BUILDING THE CALENDAR WITH THE YEAR
  // ───────────────────────────────────────────────────────────────

  /**
   * Write every week of a brand-new year. Runs inside the caller's
   * transaction, so a year and its calendar are one atomic act — half a year
   * is not a state this system should ever be able to reach.
   *
   * Returns how many weeks were written and how many of them are off, which
   * is what the create response reports back to the admin.
   */
  async materialise(
    m: EntityManager,
    year: AcademicYear,
    setting: AttendanceSetting,
    skips: ScheduleSkipDto[],
  ): Promise<{ created: number; off: number }> {
    const dates = this.datesOf(year);
    const reasonByDate = new Map(skips.map((s) => [s.date, s.reason]));

    /*
      A skip outside the year's own weeks is refused rather than dropped.
      Accepting it silently is the worst outcome available: the admin sees the
      week accepted and finds it still counting in March.
    */
    const planned = new Set(dates);
    const stray = skips.find((s) => !planned.has(s.date));
    if (stray) {
      throw new BadRequestException(
        `Tuần nghỉ ${stray.date} không nằm trong niên khóa`,
      );
    }

    await m.insert(
      StudySession,
      dates.map((date) => ({
        academicYearId: year.id,
        date,
        sessionType: reasonByDate.has(date)
          ? SessionType.CANCELLED
          : SessionType.REGULAR,
        title: null,
        cancelReason: reasonByDate.get(date) ?? null,
        // The ONE place a snapshot is taken. See rule 3 above.
        ...this.factory.buildSnapshot(date, setting),
      })),
    );

    return { created: dates.length, off: reasonByDate.size };
  }

  // ───────────────────────────────────────────────────────────────
  //  READING IT
  // ───────────────────────────────────────────────────────────────

  /** The calendar as it stands: every week, what is on it, what it would take. */
  async plan(academicYearId: string): Promise<SessionSchedulePlan> {
    const year = await this.requireYear(academicYearId);
    const existing = await this.loadSessions(year.id);

    /*
      The plan opens on the weeks that are ALREADY off, not on an empty list.
      A form that starts blank is a form that gets submitted blank, and under
      this API "the list of weeks off, in full" means a blank submission turns
      every break in the year back on.
    */
    return this.buildPlan(year, this.currentSkips(existing), existing);
  }

  async previewSkips(
    academicYearId: string,
    skips: ScheduleSkipDto[],
  ): Promise<SessionSchedulePlan> {
    const year = await this.requireYear(academicYearId);
    return this.buildPlan(year, skips, await this.loadSessions(year.id));
  }

  // ───────────────────────────────────────────────────────────────
  //  WRITING IT
  // ───────────────────────────────────────────────────────────────

  /**
   * Restate which weeks are off. ADMIN only — enforced here as well as on the
   * controller, because this is the one call left that can move every
   * attendance score in the parish at once.
   *
   * Returns the plan AS IT WAS BEFORE THE WRITE, marked applied, so the
   * screen can report what it did ("nghỉ 3, mở lại 1") rather than a list of
   * thirty-five weeks that all now say KEEP.
   */
  async applySkips(
    user: JwtPayload,
    academicYearId: string,
    skips: ScheduleSkipDto[],
    ipAddress: string | null,
  ): Promise<SessionSchedulePlan> {
    if (user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Chỉ Admin được sửa tuần nghỉ');
    }

    const year = await this.requireYear(academicYearId);
    assertYearOpen(year);

    const existing = await this.loadSessions(year.id);
    const plan = await this.buildPlan(year, skips, existing);
    const setting = await this.requireSetting(year.id);

    await this.sessions.manager.transaction(async (m) => {
      for (const week of plan.weeks) {
        if (week.action === 'KEEP') continue;

        /*
          CREATE is not the normal path any more — a year created through the
          app already has all its weeks. It survives for the years that
          predate that, whose calendar may have gaps: a missing Sunday is a
          week silently absent from every child's denominator, and the first
          save of a week off is the right moment to fill it in.
        */
        if (week.action === 'CREATE') {
          await m.insert(StudySession, {
            academicYearId: year.id,
            date: week.date,
            sessionType: week.skipped
              ? SessionType.CANCELLED
              : SessionType.REGULAR,
            title: null,
            cancelReason: week.skipped ? week.reason : null,
            ...this.factory.buildSnapshot(week.date, setting),
          });
          continue;
        }

        // CANCEL and REOPEN touch two columns and deliberately not the four
        // timestamps: a week that comes back counts under the rules it was
        // created with, not under today's configuration.
        await m.update(StudySession, week.sessionId as string, {
          sessionType: week.skipped
            ? SessionType.CANCELLED
            : SessionType.REGULAR,
          cancelReason: week.skipped ? week.reason : null,
        });
      }

      /**
       * ONE audit row for the whole plan, not one per week.
       *
       * The question this trail has to answer is "who changed the calendar,
       * and to what" — thirty-five rows saying a Sunday moved would bury the
       * answer in the trail that exists to give it.
       */
      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'academic_year.weeks',
          entity: 'academic_year',
          entityId: year.id,
          before: {
            skips: existing
              .filter((s) => s.sessionType === SessionType.CANCELLED)
              .map((s) => ({ date: s.date, reason: s.cancelReason })),
          },
          after: {
            created: plan.totals.create,
            cancelled: plan.totals.cancel,
            reopened: plan.totals.reopen,
            countedWeeks: plan.totals.counted,
            skips: plan.weeks
              .filter((w) => w.skipped)
              .map((w) => ({ date: w.date, reason: w.reason })),
          },
          reason: null,
          ipAddress,
        }),
      );
    });

    return { ...plan, applied: true };
  }

  // ───────────────────────────────────────────────────────────────
  //  THE PLAN ITSELF
  // ───────────────────────────────────────────────────────────────

  /**
   * Turn the year's fixed range into the list of weeks it produces, each
   * carrying what would happen to it and what is already hanging off it.
   *
   * PURE OF SIDE EFFECTS: preview and apply both call this, which is the only
   * reason the confirmation screen can be trusted — it is not a description
   * of the write, it IS the write's input.
   */
  private async buildPlan(
    year: AcademicYear,
    skips: ScheduleSkipDto[],
    existing: StudySession[],
  ): Promise<SessionSchedulePlan> {
    const dates = this.datesOf(year);
    const planned = new Set(dates);

    const stray = skips.find((s) => !planned.has(s.date));
    if (stray) {
      throw new BadRequestException(
        `Tuần nghỉ ${stray.date} không nằm trong niên khóa`,
      );
    }

    const reasonByDate = new Map(skips.map((s) => [s.date, s.reason]));
    const byDate = new Map(existing.map((s) => [s.date, s]));
    const sheetCounts = await this.countSheets(existing.map((s) => s.id));

    const weeks: SessionScheduleWeek[] = dates.map((date, i) => {
      const current = byDate.get(date) ?? null;
      const skipped = reasonByDate.has(date);
      const reason = skipped ? (reasonByDate.get(date) as string) : null;

      return {
        index: i + 1,
        date,
        sessionId: current?.id ?? null,
        currentType: current?.sessionType ?? null,
        skipped,
        reason,
        action: resolveAction(current, skipped, reason),
        sheetCount: current ? (sheetCounts.get(current.id) ?? 0) : 0,
      };
    });

    const strays: SessionScheduleStray[] = existing
      .filter((s) => !planned.has(s.date))
      .map((s) => ({
        sessionId: s.id,
        date: s.date,
        sessionType: s.sessionType,
        title: s.title,
        sheetCount: sheetCounts.get(s.id) ?? 0,
      }));

    const count = (a: ScheduleWeekAction) =>
      weeks.filter((w) => w.action === a).length;

    return {
      academicYearId: year.id,
      academicYearName: year.name,
      isCurrentYear: year.isCurrent,
      closedAt: year.closedAt?.toISOString() ?? null,
      startDate: year.startDate,
      endDate: year.endDate,
      weekday: year.sessionWeekday,
      weeks,
      strays,
      totals: {
        create: count('CREATE'),
        cancel: count('CANCEL'),
        reopen: count('REOPEN'),
        keep: count('KEEP'),
        /**
         * The weeks that will count once this is applied — plan weeks that
         * are not off, PLUS the sessions outside the weekly rhythm that are
         * not cancelled. A make-up class on a Saturday counts towards a
         * child's score, so leaving it out here would print a denominator
         * the scoring code disagrees with.
         */
        counted:
          weeks.filter((w) => !w.skipped).length +
          strays.filter((s) => s.sessionType !== SessionType.CANCELLED).length,
      },
      applied: false,
    };
  }

  /**
   * The dates this year is made of.
   *
   * MAX_WEEKS is checked here rather than only in the DTO because it is the
   * one guard against a mistyped end date ('2035' for '2026') turning into
   * four hundred thousand rows. It is a typo-catcher, not a rule about how
   * long a school year may be.
   */
  private datesOf(year: AcademicYear): string[] {
    const dates = enumerateWeekdays(
      year.startDate,
      year.endDate,
      year.sessionWeekday,
    );
    if (dates.length === 0) {
      throw new BadRequestException(
        'Niên khóa không chứa tuần học nào — kiểm tra lại tuần bắt đầu và tuần kết thúc',
      );
    }
    if (dates.length > MAX_WEEKS) {
      throw new BadRequestException(
        `Niên khóa có ${dates.length} tuần — kiểm tra lại tuần kết thúc (tối đa ${MAX_WEEKS} tuần)`,
      );
    }
    return dates;
  }

  /** The weeks currently off, expressed as the skip list that produced them. */
  private currentSkips(existing: StudySession[]): ScheduleSkipDto[] {
    return existing
      .filter((s) => s.sessionType === SessionType.CANCELLED)
      .map((s) => ({
        date: s.date,
        // A cancelled session with no reason predates this feature. Say so
        // rather than inventing one — the required field on the form then
        // makes the admin supply it.
        reason: s.cancelReason ?? 'Không rõ lý do (khai báo trước đây)',
      }));
  }

  private async loadSessions(academicYearId: string): Promise<StudySession[]> {
    return this.sessions.find({
      where: { academicYearId },
      order: { date: 'ASC' },
    });
  }

  /** Sheets per session, in one query. Used only to warn, never to block. */
  private async countSheets(
    sessionIds: string[],
  ): Promise<Map<string, number>> {
    if (sessionIds.length === 0) return new Map();

    const rows = await this.sessions.manager
      .createQueryBuilder()
      .from('attendance_sheets', 'sh')
      .select('sh.session_id', 'sessionId')
      .addSelect('COUNT(*)', 'count')
      .where('sh.session_id IN (:...ids)', { ids: sessionIds })
      .groupBy('sh.session_id')
      .getRawMany<{ sessionId: string; count: string }>();

    return new Map(rows.map((r) => [r.sessionId, Number(r.count)]));
  }

  /**
   * No visibility check: every route into this service is ADMIN already, and
   * an admin sees every year.
   */
  private async requireYear(academicYearId: string): Promise<AcademicYear> {
    const year = await this.years.findOne({ where: { id: academicYearId } });
    if (!year) throw new NotFoundException('Không tìm thấy niên khóa');
    return year;
  }

  private async requireSetting(
    academicYearId: string,
  ): Promise<AttendanceSetting> {
    const setting = await this.settings.findOne({ where: { academicYearId } });
    if (!setting) {
      throw new NotFoundException(
        'Niên khóa chưa có cấu hình điểm danh (attendance_settings)',
      );
    }
    return setting;
  }
}

/**
 * ════════════════════════════════════════════════════════════════
 *  THE ONE SENTENCE THAT MAKES "ĐÃ ĐÓNG" MEAN SOMETHING
 * ════════════════════════════════════════════════════════════════
 *
 * A closed year is an archive. Every write that could reach into one goes
 * through this function — the calendar edits here, the attendance writes in
 * AttendanceService, the one-off session edits in SessionsService — so that
 * "đóng niên khóa" is a property of the data and not a button that hides a
 * screen.
 *
 * It is a plain function rather than a method so the check cannot depend on
 * which module you are standing in. Anything holding an AcademicYear can ask.
 */
export function assertYearOpen(year: {
  name: string;
  closedAt: Date | null;
}): void {
  if (!year.closedAt) return;
  throw new ConflictException(
    `Niên khóa ${year.name} đã đóng — hồ sơ điểm danh đã lưu trữ và không sửa được nữa`,
  );
}
