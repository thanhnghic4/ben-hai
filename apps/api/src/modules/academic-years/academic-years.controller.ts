import { Body, Controller, Get, Param, Patch, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import {
  createAcademicYearSchema,
  reopenAcademicYearSchema,
  updateAcademicYearSchema,
  updateAttendanceWeeksSchema,
  UserRole,
  type CreateAcademicYearDto,
  type ReopenAcademicYearDto,
  type UpdateAcademicYearDto,
  type UpdateAttendanceWeeksDto,
} from '@benhai/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import type { JwtPayload } from '../auth/jwt-payload';
import { AcademicYearsService } from './academic-years.service';
import { YearCalendarService } from './year-calendar.service';

/**
 * ════════════════════════════════════════════════════════════════
 *  ONE PLACE FOR THE YEAR AND EVERYTHING THAT IS TRUE OF IT
 * ════════════════════════════════════════════════════════════════
 *
 * The weeks used to live under /sessions/schedule, on a screen of their own,
 * because they were thought of as "the calendar" — a thing beside the year.
 * They are not: they ARE the year. A niên khóa is a name, a first week, a
 * last week, and the weeks off in between, and splitting that across two
 * features is what let a year exist for months with no Sundays in it.
 *
 * SO THE ROUTES READ AS THE LIFECYCLE, top to bottom:
 *
 *   POST   /academic-years                       tạo — with all its weeks
 *   PATCH  /academic-years/:id                   sửa tên (only the name)
 *   PUT    /academic-years/:id/attendance-weeks  sửa tuần nghỉ
 *   POST   /academic-years/:id/current           chuyển sang niên khóa này
 *   POST   /academic-years/:id/close             đóng — lưu trữ hồ sơ
 *   POST   /academic-years/:id/reopen            mở lại, kèm lý do
 *
 * There is no DELETE and there will not be one. A year is the parent of every
 * attendance record inside it.
 */
@Controller('academic-years')
export class AcademicYearsController {
  constructor(
    private readonly years: AcademicYearsService,
    private readonly calendar: YearCalendarService,
  ) {}

  /**
   * NO @Roles — the list itself IS the permission check, exactly as it is on
   * /classes. A catechist gets one row (the current year), everybody else
   * gets all of them, and the filter happens in SQL rather than in a
   * decorator that could be removed without anything failing.
   */
  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.years.list(user);
  }

  @Roles(UserRole.ADMIN)
  @Post()
  create(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(createAcademicYearSchema))
    dto: CreateAcademicYearDto,
    @Req() req: Request,
  ) {
    return this.years.create(user, dto, req.ip ?? null);
  }

  @Roles(UserRole.ADMIN)
  @Patch(':academicYearId')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('academicYearId') academicYearId: string,
    @Body(new ZodValidationPipe(updateAcademicYearSchema))
    dto: UpdateAcademicYearDto,
    @Req() req: Request,
  ) {
    return this.years.update(user, academicYearId, dto, req.ip ?? null);
  }

  // ───────────────────────────────────────────────────────────────
  //  THE WEEKS
  // ───────────────────────────────────────────────────────────────

  /**
   * The year's weeks as they stand, with the weeks off already filled in.
   *
   * ADMIN only, like the two writes below it. Everybody else reads the weeks
   * through /attendance/weeks, which answers a different question ("what has
   * been marked") and is scoped to the caller's own classes.
   */
  @Roles(UserRole.ADMIN)
  @Get(':academicYearId/attendance-weeks')
  weeks(@Param('academicYearId') academicYearId: string) {
    return this.calendar.plan(academicYearId);
  }

  /** A dry run: what this list of weeks off WOULD do, sheets and all. */
  @Roles(UserRole.ADMIN)
  @Post(':academicYearId/attendance-weeks/preview')
  previewWeeks(
    @Param('academicYearId') academicYearId: string,
    @Body(new ZodValidationPipe(updateAttendanceWeeksSchema))
    dto: UpdateAttendanceWeeksDto,
  ) {
    return this.calendar.previewSkips(academicYearId, dto.skips);
  }

  /**
   * PUT, not PATCH: the body is the complete list of weeks off, and a week
   * comes back on by leaving the list. See UpdateAttendanceWeeksDto.
   */
  @Roles(UserRole.ADMIN)
  @Put(':academicYearId/attendance-weeks')
  updateWeeks(
    @CurrentUser() user: JwtPayload,
    @Param('academicYearId') academicYearId: string,
    @Body(new ZodValidationPipe(updateAttendanceWeeksSchema))
    dto: UpdateAttendanceWeeksDto,
    @Req() req: Request,
  ) {
    return this.calendar.applySkips(user, academicYearId, dto.skips, req.ip ?? null);
  }

  // ───────────────────────────────────────────────────────────────
  //  THE THREE WRITES THAT MOVE THE WHOLE PARISH
  // ───────────────────────────────────────────────────────────────

  /**
   * Its own route, not a field on the PATCH above: this is the write that
   * moves every screen in the parish, and it must not be able to ride along
   * inside an edit of the year's name.
   */
  @Roles(UserRole.ADMIN)
  @Post(':academicYearId/current')
  setCurrent(
    @CurrentUser() user: JwtPayload,
    @Param('academicYearId') academicYearId: string,
    @Req() req: Request,
  ) {
    return this.years.setCurrent(user, academicYearId, req.ip ?? null);
  }

  /** Đóng niên khóa: lock every sheet in it and freeze the whole year. */
  @Roles(UserRole.ADMIN)
  @Post(':academicYearId/close')
  close(
    @CurrentUser() user: JwtPayload,
    @Param('academicYearId') academicYearId: string,
    @Req() req: Request,
  ) {
    return this.years.close(user, academicYearId, req.ip ?? null);
  }

  /** The way back, with a reason that goes into the audit trail. */
  @Roles(UserRole.ADMIN)
  @Post(':academicYearId/reopen')
  reopen(
    @CurrentUser() user: JwtPayload,
    @Param('academicYearId') academicYearId: string,
    @Body(new ZodValidationPipe(reopenAcademicYearSchema))
    dto: ReopenAcademicYearDto,
    @Req() req: Request,
  ) {
    return this.years.reopen(user, academicYearId, dto, req.ip ?? null);
  }
}
