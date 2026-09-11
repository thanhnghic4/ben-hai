import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UsePipes,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { loginSchema, type LoginDto } from '@benhai/shared';
import { Public } from '../../common/public.decorator';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthService } from './auth.service';
import { CurrentUser } from './current-user.decorator';
import type { JwtPayload } from './jwt-payload';

const REFRESH_COOKIE = 'benhai_refresh';
const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * The refresh cookie is scoped to /api/auth: it is never attached to ordinary
 * API calls, so it cannot leak through an unrelated endpoint.
 *
 * COOKIE_DOMAIN is only applied in production. In development the frontend
 * runs on localhost, and a cookie scoped to .giaoxubenhai.org would simply be
 * dropped — a confusing way to lose an afternoon.
 */
function refreshCookieOptions(): CookieOptions {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    domain: isProd ? process.env.COOKIE_DOMAIN : undefined,
    path: '/api/auth',
    maxAge: NINETY_DAYS_MS,
  };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /**
   * Rate limited on the parish's terms rather than a textbook's.
   *
   * ThrottlerGuard keys its counter by IP, and the church WiFi NATs all thirty
   * catechists behind ONE public address. So this budget is shared by everyone
   * standing in the churchyard — it is not spent per person. At the previous
   * limit of five, the sixth catechist to log in on rollout morning was simply
   * refused, and logins cluster exactly like that: rollout day, every ninety
   * days when the refresh token expires, and whenever someone changes phone.
   *
   * The cost of 50 is real and worth naming: 72,000 guesses a day per IP,
   * against usernames that follow an obvious pattern (`admin`, `ht.an`) and
   * passwords a person chose. What actually resolves the tension is keying
   * THIS throttle by username instead of IP — thirty different people logging
   * in becomes thirty separate budgets, while thirty guesses at one account
   * still trips almost immediately. Do that before real parish data lands here.
   */
  @Public()
  @Throttle({ default: { limit: 50, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  @UsePipes(new ZodValidationPipe(loginSchema))
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const user = await this.auth.validateCredentials(dto.username, dto.password);
    const tokens = await this.auth.issueTokens(user);

    res.cookie(REFRESH_COOKIE, tokens.refreshToken, refreshCookieOptions());

    return {
      accessToken: tokens.accessToken,
      user: {
        id: user.id,
        personId: user.personId,
        username: user.username,
        role: user.role,
        // The frontend must force a password change before letting the user
        // anywhere else — accounts are provisioned by an admin with a
        // temporary password handed over in person.
        mustChangePassword: user.mustChangePassword,
      },
    };
  }

  /**
   * Called when an access token expires. During attendance the app makes no
   * network calls at all, so an access token quietly expiring while offline
   * costs nothing — the app refreshes once it is back on WiFi, before
   * pushing the sync queue.
   *
   * Raised for the same NAT reason as login, and this is the endpoint that
   * actually bites. The access token lives in a module variable and nowhere
   * else, so EVERY app open spends one refresh. Thirty catechists arriving at
   * 8am is thirty refreshes in a minute from a single IP — and since their
   * tokens are then all issued within seconds of each other, they expire
   * together fifteen minutes later and do it a second time. A 429 here does
   * not retry: refreshSession() returns false and the catechist lands on the
   * login screen, mid-churchyard, holding a phone full of unsynced taps.
   */
  @Public()
  @Throttle({ default: { limit: 100, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) throw new UnauthorizedException('Chưa đăng nhập');

    const { tokens, user } = await this.auth.refresh(token);
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, refreshCookieOptions());

    return { accessToken: tokens.accessToken, role: user.role };
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(REFRESH_COOKIE, { ...refreshCookieOptions(), maxAge: undefined });
  }

  @Get('me')
  me(@CurrentUser() user: JwtPayload) {
    return user;
  }
}
