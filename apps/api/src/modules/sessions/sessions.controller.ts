import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import {
  createSessionSchema,
  updateSessionSchema,
  UserRole,
  type CreateSessionDto,
  type UpdateSessionDto,
} from '@benhai/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import type { JwtPayload } from '../auth/jwt-payload';
import { SessionsService, toSummary } from './sessions.service';

/**
 * What is LEFT here after the calendar moved.
 *
 * The year's weeks — tuần bắt đầu, tuần kết thúc, tuần nghỉ — are part of the
 * academic year now and live under /academic-years/:id/attendance-weeks. What
 * remains is reading the calendar, and the two one-session doors the weekly
 * rhythm cannot express: a make-up class, and the Sunday called off at nine on
 * Saturday night.
 */
@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  /** Every signed-in user may read the calendar; it contains no student data. */
  @Get()
  list() {
    return this.sessions.listForCurrentYear();
  }

  /** The session the attendance screen should open by default. */
  @Get('current')
  current() {
    return this.sessions.currentSummary();
  }

  /**
   * One session — the Sunday called off after the year's calendar was drawn.
   *
   * ADMIN only, and MANAGER deliberately not: adding one make-up Sunday
   * (POST below) is academic-board housekeeping, but turning a week off takes
   * it out of the denominator of every child's score. The service checks the
   * role again — a route this powerful should not be one forgotten decorator
   * away from being open.
   */
  @Roles(UserRole.ADMIN)
  @Patch(':sessionId')
  async update(
    @CurrentUser() user: JwtPayload,
    @Param('sessionId') sessionId: string,
    @Body(new ZodValidationPipe(updateSessionSchema)) dto: UpdateSessionDto,
    @Req() req: Request,
  ) {
    return toSummary(
      await this.sessions.updateSession(user, sessionId, dto, req.ip ?? null),
    );
  }

  /** A session OUTSIDE the weekly rhythm: a make-up class, a feast day moved. */
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Post()
  create(@Body(new ZodValidationPipe(createSessionSchema)) dto: CreateSessionDto) {
    return this.sessions.create(dto);
  }
}
