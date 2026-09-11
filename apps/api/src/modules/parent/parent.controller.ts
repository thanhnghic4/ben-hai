import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Response } from 'express';
import { parentSessionSchema, type ParentSessionDto } from '@benhai/shared';
import { Public } from '../../common/public.decorator';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  CurrentParent,
  PARENT_COOKIE,
  PARENT_SESSION_MAX_AGE_MS,
  ParentGuard,
  type ParentSession,
} from './parent-session';
import { ParentService } from './parent.service';

/**
 * The cookie is scoped to /api/parent and nowhere else, exactly as the
 * refresh cookie is scoped to /api/auth: it is never attached to an ordinary
 * API call, so it cannot leak out through an unrelated endpoint.
 *
 * COOKIE_DOMAIN is applied only in production, for the reason written at
 * length in .env.example — a cookie stamped with a domain the page is not
 * served from is silently dropped, and the symptom is a portal that appears
 * to accept the code and then asks for it again on the next page load.
 */
function parentCookieOptions(): CookieOptions {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    domain: isProd ? process.env.COOKIE_DOMAIN : undefined,
    path: '/api/parent',
    maxAge: PARENT_SESSION_MAX_AGE_MS,
  };
}

/**
 * ════════════════════════════════════════════════════════════════
 *  THE PARENT PORTAL — PUBLIC, AND THE ONLY PUBLIC DATA ENDPOINT
 * ════════════════════════════════════════════════════════════════
 *
 * @Public() opts these out of the global JwtAuthGuard, which is otherwise the
 * thing that makes forgetting a guard fail closed. Every one of them is
 * therefore either guarded by ParentGuard or takes nothing but a code — there
 * is no third kind of route in this controller, and there must not be.
 */
@Controller('parent')
export class ParentController {
  constructor(private readonly parent: ParentService) {}

  /**
   * ONE MINUTE, TEN TRIES, PER IP — the only brute-force ceiling in front of
   * ~1000 codes.
   *
   * Sized against how it is really used rather than against the arithmetic.
   * A parent scans a QR and posts once; a parent typing a 16-character code
   * off a slip mistypes it twice, maybe three times. Ten is generous for
   * that and ruinous for guessing: 14,400 attempts a day against a 95-bit
   * space is not a strategy, it is a way of filling somebody's logs.
   *
   * NOTE THE SHARED-IP PROBLEM, same as /auth/login: a family on the church
   * WiFi shares one budget. Ten still covers a parents' meeting where a
   * handful of people scan at once — and unlike the catechists' login, this
   * is not thirty people arriving in the same minute every Sunday.
   */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('session')
  @HttpCode(204)
  async openSession(
    @Body(new ZodValidationPipe(parentSessionSchema)) dto: ParentSessionDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const token = await this.parent.openSession(dto.code);
    res.cookie(PARENT_COOKIE, token, parentCookieOptions());
    /**
     * 204, carrying NOTHING.
     *
     * The page fetches the portal in a second request instead. That is one
     * extra round trip on a 4G phone, spent deliberately: the response to the
     * request whose URL contained the code is the one most likely to end up
     * in a proxy log or a shared screenshot, and there is no reason for a
     * child's record to be in it.
     */
  }

  /** Signing off on a shared phone. Clearing the cookie is the whole job. */
  @Public()
  @Delete('session')
  @HttpCode(204)
  closeSession(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(PARENT_COOKIE, parentCookieOptions());
  }

  /**
   * The whole page, in one request.
   *
   * `academicYearId` picks a year from the list the payload itself carries.
   * An id that is not this child's simply falls back to the current year
   * rather than erroring — ParentService.portal only ever looks inside years
   * it has already loaded for this child, so a guessed id selects nothing
   * and reveals nothing.
   */
  @Public()
  @UseGuards(ParentGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('portal')
  portal(
    @CurrentParent() session: ParentSession,
    @Query('academicYearId') academicYearId?: string,
  ) {
    return this.parent.portal(session, academicYearId ?? null);
  }
}
