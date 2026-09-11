import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DateTime } from 'luxon';
import {
  SessionType,
  UserRole,
  type CreateSessionDto,
  type StudySessionSummary,
  type UpdateSessionDto,
} from '@benhai/shared';
import { AcademicYear } from '../../entities/academic-year.entity';
import { AcademicYearsService } from '../academic-years/academic-years.service';
import { AttendanceSetting } from '../../entities/attendance-setting.entity';
import { AuditLog } from '../../entities/audit-log.entity';
import { StudySession } from '../../entities/study-session.entity';
import type { JwtPayload } from '../auth/jwt-payload';
import { APP_TZ, SessionFactoryService } from './session-factory.service';

/**
 * Study sessions — the calendar the attendance sheets hang off.
 *
 * The whole point of this service is to be the ONLY caller of
 * SessionFactoryService.buildSnapshot(). Attendance never reads
 * AttendanceSetting; it reads the four timestamps frozen onto the session.
 * See README decision #3.
 */
@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(StudySession)
    private readonly sessions: Repository<StudySession>,
    private readonly years: AcademicYearsService,
    @InjectRepository(AttendanceSetting)
    private readonly settings: Repository<AttendanceSetting>,
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
    private readonly factory: SessionFactoryService,
  ) {}

  /** Today in Vietnam local time, as YYYY-MM-DD. Never the server's timezone. */
  static today(): string {
    return DateTime.now().setZone(APP_TZ).toISODate() as string;
  }

  /**
   * Delegated, not reimplemented. "Which year is it" is asked by nearly every
   * service in the app, and a second copy of the query is how one of them
   * ends up disagreeing the day the rule changes.
   */
  async currentYear(): Promise<AcademicYear> {
    return this.years.requireCurrent();
  }

  async listForCurrentYear(): Promise<StudySessionSummary[]> {
    const year = await this.currentYear();
    const rows = await this.sessions.find({
      where: { academicYearId: year.id },
      order: { date: 'DESC' },
    });
    return rows.map(toSummary);
  }

  /**
   * The session the app should open right now.
   *
   * Falls back to the most recent past session rather than failing: a
   * catechist finishing last Sunday's sheet on Tuesday evening is the normal
   * case, not an error. Only a year with no sessions at all is a real problem.
   */
  async resolveCurrentSession(): Promise<StudySession> {
    const year = await this.currentYear();
    const today = SessionsService.today();

    const exact = await this.sessions.findOne({
      where: { academicYearId: year.id, date: today },
    });
    // Even a CANCELLED session is returned when it IS today: the screen has
    // to be able to say "tuần này nghỉ — Tết" rather than quietly showing
    // last week and letting somebody mark the wrong Sunday.
    if (exact) return exact;

    /**
     * The fallback deliberately SKIPS cancelled weeks.
     *
     * The catechist finishing Sunday's sheet on Tuesday is the normal case
     * this fallback exists for. During a break there is nothing to finish —
     * and returning the cancelled session would hand every class an
     * unopenable sheet (openSheet refuses a cancelled session) for as long
     * as the break lasts. The last week that actually happened is the one
     * they are still working on.
     */
    const latest = await this.sessions
      .createQueryBuilder('s')
      .where('s.academicYearId = :yearId', { yearId: year.id })
      .andWhere('s.date <= :today', { today })
      .andWhere('s.sessionType != :cancelled', {
        cancelled: SessionType.CANCELLED,
      })
      .orderBy('s.date', 'DESC')
      .getOne();

    if (!latest) {
      throw new NotFoundException(
        'Niên khóa hiện hành chưa có buổi học nào. Admin cần tạo lịch buổi học.',
      );
    }
    return latest;
  }

  /**
   * The same session as resolveCurrentSession, mapped through the one
   * function that builds a summary. The controller used to assemble this
   * object by hand, which is how `cancelReason` reached every screen except
   * the one that opens on a Sunday morning.
   */
  async currentSummary(): Promise<StudySessionSummary> {
    return toSummary(await this.resolveCurrentSession());
  }

  async findById(sessionId: string): Promise<StudySession> {
    const session = await this.sessions.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Không tìm thấy buổi học');
    return session;
  }

  /**
   * Create one session. The four timestamps are frozen HERE, from the config
   * as it stands today, and are never recomputed afterwards.
   */
  async create(input: CreateSessionDto): Promise<StudySessionSummary> {
    const year = await this.currentYear();
    // The register of a closed year does not grow a new week. See
    // AcademicYearsService.close.
    await this.years.assertOpen(year.id);

    if (input.date < year.startDate || input.date > year.endDate) {
      throw new BadRequestException(
        `Ngày ${input.date} nằm ngoài niên khóa ${year.name}`,
      );
    }

    const setting = await this.settings.findOne({
      where: { academicYearId: year.id },
    });
    if (!setting) {
      throw new NotFoundException(
        'Niên khóa chưa có cấu hình điểm danh (attendance_settings)',
      );
    }

    const exists = await this.sessions.findOne({
      where: { academicYearId: year.id, date: input.date },
    });
    if (exists) throw new ConflictException(`Buổi học ${input.date} đã tồn tại`);

    const snapshot = this.factory.buildSnapshot(input.date, setting);
    const saved = await this.sessions.save(
      this.sessions.create({
        academicYearId: year.id,
        date: input.date,
        sessionType: input.sessionType ?? SessionType.REGULAR,
        title: input.title ?? null,
        cancelReason: input.cancelReason ?? null,
        ...snapshot,
      }),
    );

    return toSummary(saved);
  }

  /**
   * ════════════════════════════════════════════════════════════════
   *  ONE SESSION, CHANGED AFTER THE FACT — ADMIN ONLY, AUDITED
   * ════════════════════════════════════════════════════════════════
   *
   * The escape hatch the year's weeks screen cannot cover: the Sunday called
   * off at nine on Saturday night, and the make-up class on a Saturday that
   * sits outside the weekly rhythm altogether.
   *
   * Cancelling here leaves every sheet and record exactly where it is — they
   * simply stop counting, which is what "nghỉ" means and is why this is not a
   * delete. The four timestamps are not touched either: a session keeps the
   * rules it was created under (README decision #3).
   */
  async updateSession(
    user: JwtPayload,
    sessionId: string,
    dto: UpdateSessionDto,
    ipAddress: string | null,
  ): Promise<StudySession> {
    if (user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Chỉ Admin được sửa buổi học');
    }

    const session = await this.sessions.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Không tìm thấy buổi học');
    await this.years.assertOpen(session.academicYearId);

    const before = {
      sessionType: session.sessionType,
      title: session.title,
      cancelReason: session.cancelReason,
    };
    const after = {
      sessionType: dto.sessionType,
      title: dto.title ?? null,
      cancelReason:
        dto.sessionType === SessionType.CANCELLED
          ? (dto.cancelReason ?? null)
          : null,
    };

    await this.sessions.manager.transaction(async (m) => {
      await m.update(StudySession, sessionId, after);
      await m.save(
        this.auditLogs.create({
          actorId: user.sub,
          action: 'session.update',
          entity: 'study_session',
          entityId: sessionId,
          before,
          after,
          reason: after.cancelReason,
          ipAddress,
        }),
      );
    });

    return { ...session, ...after } as StudySession;
  }
}

export function toSummary(s: StudySession): StudySessionSummary {
  return {
    sessionId: s.id,
    date: s.date,
    sessionType: s.sessionType,
    title: s.title,
    cancelReason: s.cancelReason,
    startAt: s.startAt.toISOString(),
    onTimeUntil: s.onTimeUntil.toISOString(),
    qrUntil: s.qrUntil.toISOString(),
    lockAt: s.lockAt.toISOString(),
  };
}
