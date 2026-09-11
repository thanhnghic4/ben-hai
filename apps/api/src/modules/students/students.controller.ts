import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  archivePersonSchema,
  assignStudentsSchema,
  createStudentSchema,
  listStudentsQuerySchema,
  revealContactSchema,
  updateStudentSchema,
  updateYearNoteSchema,
  UserRole,
  type ArchivePersonDto,
  type AssignStudentsDto,
  type CreateStudentDto,
  type ListStudentsQuery,
  type RevealContactDto,
  type UpdateStudentDto,
  type UpdateYearNoteDto,
} from '@benhai/shared';
import {
  ZodQueryPipe,
  ZodValidationPipe,
} from '../../common/zod-validation.pipe';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import type { JwtPayload } from '../auth/jwt-payload';
import { StudentRosterService } from './student-roster.service';
import { StudentsService } from './students.service';

/**
 * Reading is scoped per request inside the service — a catechist simply
 * never receives a child from another class, so no @Roles appears on the
 * read endpoints. Writing is the opposite: @Roles states the tier plainly
 * AND the service checks it again, because a missing guard on an edit
 * endpoint is invisible until someone goes looking for a change nobody
 * admits making.
 */
@Controller('students')
export class StudentsController {
  constructor(
    private readonly students: StudentsService,
    private readonly roster: StudentRosterService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: JwtPayload,
    @Query(new ZodQueryPipe(listStudentsQuerySchema)) query: ListStudentsQuery,
  ) {
    return this.students.list(user, query);
  }

  @Get(':id')
  profile(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.students.getProfile(user, id);
  }

  /** One academic year of Sundays for one child. Defaults to the current year. */
  @Get(':id/attendance')
  attendance(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Query('academicYearId') academicYearId?: string,
  ) {
    return this.students.getAttendanceHistory(user, id, academicYearId ?? null);
  }

  /**
   * ════════════════════════════════════════════════════════════════
   *  THE REGISTER ITSELF — ADMIN ONLY
   * ════════════════════════════════════════════════════════════════
   *
   * Adding a child, sorting children into classes, and taking a child off the
   * roster. ADMIN alone, unlike the edit routes below which the academic
   * board shares: editing a child's phone number is housekeeping, while who
   * is on the register and which class they sit in decides whose sheet they
   * appear on and whose attendance score counts them.
   *
   * The service checks the tier again — a missing guard on a route that
   * rewrites enrolments would be invisible until somebody went looking for a
   * child who had quietly left a class.
   */
  @Roles(UserRole.ADMIN)
  @Post()
  create(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(createStudentSchema)) dto: CreateStudentDto,
    @Req() req: Request,
  ) {
    return this.roster.create(user, dto, req.ip ?? null);
  }

  /**
   * XẾP LỚP. A list of children into one class, from one date.
   *
   * Not nested under a child, because the subject is the CLASS and the
   * ordinary use is two hundred at once. Moving a single child from their
   * profile is this same route with a list of one — the close-then-open rule
   * must have exactly one implementation.
   */
  @Roles(UserRole.ADMIN)
  @Post('assign')
  @HttpCode(200)
  assign(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(assignStudentsSchema)) dto: AssignStudentsDto,
    @Req() req: Request,
  ) {
    return this.roster.assign(user, dto, req.ip ?? null);
  }

  /**
   * "Cho nghỉ học" — the operation the screens offer for xóa.
   *
   * POST and not DELETE, because it deletes nothing: the enrolments close on
   * a date and the person goes inactive. A DELETE verb would describe the
   * wrong thing to anybody reading the route list, which is the same reason
   * ending a catechist's posting is a PATCH.
   */
  @Roles(UserRole.ADMIN)
  @Post(':id/archive')
  @HttpCode(200)
  archive(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(archivePersonSchema)) dto: ArchivePersonDto,
    @Req() req: Request,
  ) {
    return this.roster.archive(user, id, dto, req.ip ?? null);
  }

  @Roles(UserRole.ADMIN)
  @Post(':id/restore')
  @HttpCode(200)
  restore(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.roster.restore(user, id, req.ip ?? null);
  }

  /**
   * The real delete, and the ONLY route in this app that removes a person.
   *
   * It refuses the moment anything has been recorded against the child —
   * PersonHistoryService decides, not the caller — so in practice it reaches
   * exactly the row typed in by mistake five minutes ago.
   */
  @Roles(UserRole.ADMIN)
  @Delete(':id')
  remove(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.roster.remove(user, id, req.ip ?? null);
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateStudentSchema)) dto: UpdateStudentDto,
    @Req() req: Request,
  ) {
    return this.students.update(user, id, dto, req.ip ?? null);
  }

  /**
   * The teacher's assessment for one academic year.
   *
   * Nested under the child rather than sitting at /enrollments/:id: the note
   * is only ever reached from a profile, and the nesting is what lets the
   * service check that the enrolment actually belongs to this child.
   */
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Patch(':id/years/:enrollmentId')
  updateYearNote(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Param('enrollmentId') enrollmentId: string,
    @Body(new ZodValidationPipe(updateYearNoteSchema)) dto: UpdateYearNoteDto,
    @Req() req: Request,
  ) {
    return this.students.updateYearNote(user, id, enrollmentId, dto, req.ip ?? null);
  }

  /**
   * The parent phone, for someone who runs this child's class.
   *
   * POST rather than GET even though it reads: it WRITES to
   * SensitiveAccessLog every time, and a GET that logs is a GET that a
   * prefetch, a retry or a browser back button silently repeats — filling
   * the one log that has to stay readable with reads nobody performed.
   */
  @Post(':id/contact')
  @HttpCode(200)
  contact(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.students.readContact(user, id, null);
  }

  /**
   * A new code for the parent's slip; the old one dies immediately.
   *
   * POST, and nested under the child, for the same reason the contact
   * endpoint is: it WRITES. A GET that rotates a credential is a GET that a
   * browser prefetch or a double-tap silently spends twice, invalidating a
   * slip that was printed and handed over thirty seconds earlier.
   */
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Post(':id/parent-code/rotate')
  @HttpCode(200)
  rotateParentCode(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.students.rotateParentCode(user, id, req.ip ?? null);
  }

  /** Break glass: any catechist, with a reason, marked outOfScope in the log. */
  @Post(':id/contact/reveal')
  @HttpCode(200)
  reveal(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(revealContactSchema)) dto: RevealContactDto,
  ) {
    return this.students.readContact(user, id, dto.reason);
  }
}
