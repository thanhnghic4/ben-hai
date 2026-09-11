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
  assignCatechistSchema,
  createAccountSchema,
  createCatechistSchema,
  endAssignmentSchema,
  listCatechistsQuerySchema,
  updateAccountSchema,
  updateCatechistSchema,
  UserRole,
  type ArchivePersonDto,
  type AssignCatechistDto,
  type CreateAccountDto,
  type CreateCatechistDto,
  type EndAssignmentDto,
  type ListCatechistsQuery,
  type UpdateAccountDto,
  type UpdateCatechistDto,
} from '@benhai/shared';
import {
  ZodQueryPipe,
  ZodValidationPipe,
} from '../../common/zod-validation.pipe';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import type { JwtPayload } from '../auth/jwt-payload';
import { CatechistsService } from './catechists.service';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE REGISTER, BEHIND TWO DOORS
 * ════════════════════════════════════════════════════════════════
 *
 * @Roles sits on the CLASS, so every route here is closed to a catechist and
 * to an observer by default — including any route added later by somebody
 * who never read this comment. That is the opposite arrangement to
 * StudentsController, where reads are open and scoped in SQL, and it is
 * deliberate: there is no "your own catechists", so a route that forgot its
 * guard would expose the whole staff register plus who holds which login.
 *
 * The account routes then narrow to ADMIN with their own @Roles, which
 * OVERRIDES the class-level one (getAllAndOverride, see RolesGuard). The
 * service re-checks both tiers anyway.
 */
@Roles(UserRole.ADMIN, UserRole.MANAGER)
@Controller('catechists')
export class CatechistsController {
  constructor(private readonly catechists: CatechistsService) {}

  @Get()
  list(
    @CurrentUser() user: JwtPayload,
    @Query(new ZodQueryPipe(listCatechistsQuerySchema))
    query: ListCatechistsQuery,
  ) {
    return this.catechists.list(user, query);
  }

  @Get(':id')
  profile(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.catechists.getProfile(user, id);
  }

  /**
   * ADMIN, not ADMIN/MANAGER like the class-level decorator above. Putting
   * somebody on the register and posting them to a class are access grants —
   * a posting is what ClassScopeService reads to decide whose children a
   * person may see. Editing an existing row is not, and stays with the board.
   */
  @Roles(UserRole.ADMIN)
  @Post()
  create(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(createCatechistSchema)) dto: CreateCatechistDto,
    @Req() req: Request,
  ) {
    return this.catechists.create(user, dto, req.ip ?? null);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateCatechistSchema)) dto: UpdateCatechistDto,
    @Req() req: Request,
  ) {
    return this.catechists.update(user, id, dto, req.ip ?? null);
  }

  // ── postings ───────────────────────────────────────────────────

  @Roles(UserRole.ADMIN)
  @Post(':id/assignments')
  @HttpCode(200)
  assign(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assignCatechistSchema)) dto: AssignCatechistDto,
    @Req() req: Request,
  ) {
    return this.catechists.assign(user, id, dto, req.ip ?? null);
  }

  /**
   * PATCH, not DELETE. Ending a posting sets a date on the row; the row
   * itself has to survive, because the attendance sheets taken under it do.
   * A DELETE verb here would describe the wrong operation to anybody reading
   * the routes.
   */
  @Roles(UserRole.ADMIN)
  @Patch(':id/assignments/:enrollmentId/end')
  endAssignment(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Param('enrollmentId') enrollmentId: string,
    @Body(new ZodValidationPipe(endAssignmentSchema)) dto: EndAssignmentDto,
    @Req() req: Request,
  ) {
    return this.catechists.endAssignment(
      user,
      id,
      enrollmentId,
      dto,
      req.ip ?? null,
    );
  }

  // ── leaving the register: ADMIN only ───────────────────────────

  /**
   * "Cho nghỉ" — closes every posting, switches off the login, marks the
   * person inactive. POST and not DELETE because nothing is deleted; the
   * sheets taken under those postings stay exactly where they are.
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
    return this.catechists.archive(user, id, dto, req.ip ?? null);
  }

  @Roles(UserRole.ADMIN)
  @Post(':id/restore')
  @HttpCode(200)
  restore(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.catechists.restore(user, id, req.ip ?? null);
  }

  /** The real delete. Refused the moment anything has been recorded. */
  @Roles(UserRole.ADMIN)
  @Delete(':id')
  remove(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.catechists.remove(user, id, req.ip ?? null);
  }

  // ── logins: ADMIN only ─────────────────────────────────────────

  @Roles(UserRole.ADMIN)
  @Post(':id/account')
  createAccount(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createAccountSchema)) dto: CreateAccountDto,
    @Req() req: Request,
  ) {
    return this.catechists.createAccount(user, id, dto, req.ip ?? null);
  }

  @Roles(UserRole.ADMIN)
  @Patch(':id/account')
  updateAccount(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAccountSchema)) dto: UpdateAccountDto,
    @Req() req: Request,
  ) {
    return this.catechists.updateAccount(user, id, dto, req.ip ?? null);
  }

  /**
   * POST because it writes, and because the response carries the one and
   * only copy of the new password (see TempPasswordPayload). Nothing caches
   * a POST, which is the other half of why it is not a GET.
   */
  @Roles(UserRole.ADMIN)
  @Post(':id/account/reset-password')
  @HttpCode(200)
  resetPassword(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.catechists.resetPassword(user, id, req.ip ?? null);
  }
}
