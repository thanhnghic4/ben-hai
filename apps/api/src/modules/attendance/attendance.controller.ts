import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import {
  editStudentAttendanceSchema,
  openSheetSchema,
  overrideAttendanceSchema,
  syncAttendanceSchema,
  UserRole,
  type EditStudentAttendanceDto,
  type OpenSheetDto,
  type OverrideAttendanceDto,
  type SyncAttendanceDto,
} from '@benhai/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import type { JwtPayload } from '../auth/jwt-payload';
import { AttendanceService } from './attendance.service';
import { AttendanceWeeksService } from './attendance-weeks.service';

/**
 * Every endpoint here is class-scoped. @Roles is the coarse tier check only —
 * it answers "may this KIND of user do this KIND of thing" and never "may
 * this user touch THIS class". The class question is answered inside the
 * service, against the Enrollment table, on every single request.
 */
@Controller('attendance')
export class AttendanceController {
  constructor(
    private readonly attendance: AttendanceService,
    private readonly weeks: AttendanceWeeksService,
  ) {}

  /** The classes the caller may take attendance for. A catechist sees only their own. */
  @Get('my-classes')
  myClasses(@CurrentUser() user: JwtPayload) {
    return this.attendance.listMyClasses(user);
  }

  /**
   * ════════════════════════════════════════════════════════════════
   *  LOOKING BACK — WHICH WEEKS WERE ACTUALLY MARKED
   * ════════════════════════════════════════════════════════════════
   *
   * No @Roles, exactly like the audit trail below: the scope is resolved per
   * request from Enrollment, so a catechist gets their own classes and the
   * academic board gets all of them. A decorator here would be a coarser
   * answer to a question that already has a precise one.
   *
   * Both are GET and neither creates anything — opening October must not
   * materialise a sheet full of absences nobody asked for. Taking attendance
   * for a past week still goes through POST /attendance/open with its
   * sessionId, which is the one door that may create a sheet.
   */
  @Get('weeks')
  listWeeks(
    @CurrentUser() user: JwtPayload,
    /**
     * Omitted means the current year. A catechist asking for any other one is
     * refused by AcademicYearsService.resolveReadable — the rule lives there,
     * not in a decorator, because the same rule has to hold for the detail
     * route below where the year comes from the session rather than the URL.
     */
    @Query('academicYearId') academicYearId?: string,
  ) {
    return this.weeks.listWeeks(user, academicYearId ?? null);
  }

  @Get('weeks/:sessionId')
  weekDetail(
    @CurrentUser() user: JwtPayload,
    @Param('sessionId') sessionId: string,
  ) {
    return this.weeks.weekDetail(user, sessionId);
  }

  /**
   * POST, not GET, because it creates the sheet and its all-absent records on
   * first call. This is the ONE network step of the day — do it on WiFi.
   */
  @Post('open')
  open(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(openSheetSchema)) dto: OpenSheetDto,
  ) {
    return this.attendance.openSheet(user, dto);
  }

  /** Re-read a sheet. OBSERVER may call this; they can never call the others. */
  @Get('sheets/:sheetId')
  getSheet(@CurrentUser() user: JwtPayload, @Param('sheetId') sheetId: string) {
    return this.attendance.getSheet(user, sheetId);
  }

  /** The whole offline queue in one request. Sends back what the server actually stored. */
  @Post('sync')
  sync(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(syncAttendanceSchema)) dto: SyncAttendanceDto,
  ) {
    return this.attendance.sync(user, dto);
  }

  @Post('sheets/:sheetId/submit')
  submit(@CurrentUser() user: JwtPayload, @Param('sheetId') sheetId: string) {
    return this.attendance.submit(user, sheetId);
  }

  /**
   * THE EDIT HISTORY OF ONE CHILD, FOR THE WHOLE TEAM.
   *
   * Deliberately NOT behind @Roles. Overriding a closed sheet is ADMIN and
   * MANAGER only; READING what was overridden is for everyone who may look
   * that child up at all — the catechist of the class most of all, since
   * they are the one a parent will ask. The class-scope check is inside the
   * service, against the Enrollment table, exactly as it is for the profile.
   */
  @Get('students/:studentId/audit')
  audit(
    @CurrentUser() user: JwtPayload,
    @Param('studentId') studentId: string,
  ) {
    return this.attendance.auditHistoryForStudent(user, studentId);
  }

  /**
   * Editing a SUBMITTED or LOCKED sheet. The reason is optional; the AuditLog
   * entry is not, and it is written before the response returns.
   *
   * @Roles here is belt and braces — the service checks the role again,
   * because this is the one endpoint where a missing guard would be invisible
   * until someone went looking for a trail that was never written.
   */
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Post('sheets/:sheetId/override')
  override(
    @CurrentUser() user: JwtPayload,
    @Param('sheetId') sheetId: string,
    @Body(new ZodValidationPipe(overrideAttendanceSchema))
    dto: OverrideAttendanceDto,
    @Req() req: Request,
  ) {
    return this.attendance.override(user, sheetId, dto, req.ip ?? null);
  }

  /**
   * Rewriting ONE child's attendance for ONE Sunday, from the profile screen.
   *
   * Addressed by session + student rather than by sheet: whoever opens a
   * child's profile in March is looking at a list of Sundays, and making the
   * screen first work out which class that child was in back in October —
   * and whether anyone ever opened that sheet — would put the two rules most
   * worth getting right (see ClassScopeService) inside a React component.
   */
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Post('sessions/:sessionId/students/:studentId')
  editForStudent(
    @CurrentUser() user: JwtPayload,
    @Param('sessionId') sessionId: string,
    @Param('studentId') studentId: string,
    @Body(new ZodValidationPipe(editStudentAttendanceSchema))
    dto: EditStudentAttendanceDto,
    @Req() req: Request,
  ) {
    return this.attendance.overrideForStudentSession(
      user,
      sessionId,
      studentId,
      dto,
      req.ip ?? null,
    );
  }
}
