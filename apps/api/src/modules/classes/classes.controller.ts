import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  createClassSchema,
  updateClassSchema,
  UserRole,
  type CreateClassDto,
  type UpdateClassDto,
} from '@benhai/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import type { JwtPayload } from '../auth/jwt-payload';
import { ClassAdminService } from './class-admin.service';
import { ClassesService } from './classes.service';

/**
 * TWO LISTS OF CLASSES, on purpose, and they are not the same question.
 *
 *   GET /classes         "which classes may I open on Sunday" — scoped per
 *                        caller, current year, read by every phone in the
 *                        parish every week.
 *   GET /classes/manage  "what classes does this year have" — all of them,
 *                        with who is posted to each and whether the row can
 *                        still be removed. The desk list, for the people who
 *                        run the register.
 *
 * Collapsing them into one endpoint with a flag is how the Sunday list ends
 * up returning every class in the parish the day somebody gets the flag's
 * default wrong.
 */
@Controller('classes')
export class ClassesController {
  constructor(
    private readonly classes: ClassesService,
    private readonly admin: ClassAdminService,
  ) {}

  /**
   * Every class this caller may look into. A catechist gets their own; the
   * academic board gets all thirty.
   *
   * No @Roles: the list itself IS the permission check, resolved per request
   * from Enrollment. An endpoint that returned everything and left the
   * filtering to a decorator would be one refactor away from returning
   * everything to everyone.
   */
  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.classes.listAccessible(user);
  }

  /**
   * The management list. ADMIN and MANAGER — knowing which class has no huynh
   * trưởng in August is academic-board work, even though only ADMIN may
   * change anything below.
   */
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Get('manage')
  manage(
    @CurrentUser() user: JwtPayload,
    @Query('academicYearId') academicYearId?: string,
  ) {
    return this.admin.list(user, academicYearId ?? null);
  }

  @Roles(UserRole.ADMIN)
  @Post()
  create(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(createClassSchema)) dto: CreateClassDto,
    @Req() req: Request,
  ) {
    return this.admin.create(user, dto, req.ip ?? null);
  }

  @Roles(UserRole.ADMIN)
  @Patch(':classGroupId')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('classGroupId') classGroupId: string,
    @Body(new ZodValidationPipe(updateClassSchema)) dto: UpdateClassDto,
    @Req() req: Request,
  ) {
    return this.admin.update(user, classGroupId, dto, req.ip ?? null);
  }

  /**
   * Only ever an EMPTY class — the row typed by mistake five minutes ago.
   * The service refuses anything that has held an enrolment or a sheet; see
   * the comment there for why that is a refusal and not a warning.
   */
  @Roles(UserRole.ADMIN)
  @Delete(':classGroupId')
  remove(
    @CurrentUser() user: JwtPayload,
    @Param('classGroupId') classGroupId: string,
    @Req() req: Request,
  ) {
    return this.admin.remove(user, classGroupId, req.ip ?? null);
  }
}
