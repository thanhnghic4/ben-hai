import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../../common/public.decorator';
import type { JwtPayload } from './jwt-payload';

/**
 * Registered globally in AppModule, so every endpoint requires a valid access
 * token unless it is explicitly marked @Public(). Failing closed matters more
 * than convenience here: forgetting a guard on an endpoint that reads student
 * data should break the endpoint, not silently expose it.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new UnauthorizedException('Thiếu access token');

    try {
      request.user = await this.jwt.verifyAsync<JwtPayload>(token, {
        secret: process.env.JWT_ACCESS_SECRET,
      });
    } catch {
      // Deliberately vague: an expired token and a forged one look identical
      // to the client. The frontend reacts to 401 by calling /auth/refresh.
      throw new UnauthorizedException('Access token không hợp lệ hoặc đã hết hạn');
    }
    return true;
  }
}
