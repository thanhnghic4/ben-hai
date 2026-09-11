import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import * as argon2 from 'argon2';
import { User } from '../../entities/user.entity';
import type { JwtPayload } from './jwt-payload';

/**
 * A real argon2id hash of a random string nobody knows.
 *
 * Verified against whenever the username does not exist, so that a wrong
 * username and a wrong password take the same amount of time. Without it,
 * response timing tells an attacker which of the 30 usernames are real.
 */
const DUMMY_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$fsFGMi1Wd/W0i4hNRUYj6A$xxCOF0+3Zl1vK6iMItUiE939gXQeNVmn0mlfsco4sQs';

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
  ) {}

  /**
   * Password login. Happens at home on WiFi, not in the churchyard — see the
   * PIN note on User.pinHash for how Sunday morning actually works.
   */
  async validateCredentials(username: string, password: string): Promise<User> {
    const user = await this.users.findOne({ where: { username } });

    // Always run the verification, even with no user, to keep timing flat.
    const ok = await argon2
      .verify(user?.passwordHash ?? DUMMY_HASH, password)
      .catch(() => false);

    if (!user || !ok) {
      throw new UnauthorizedException('Sai tài khoản hoặc mật khẩu');
    }
    if (!user.isActive) {
      throw new UnauthorizedException('Tài khoản đã bị vô hiệu hóa');
    }

    await this.users.update(user.id, { lastLoginAt: new Date() });
    return user;
  }

  async issueTokens(user: User): Promise<IssuedTokens> {
    const payload: JwtPayload = {
      sub: user.id,
      personId: user.personId,
      role: user.role,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, {
        secret: process.env.JWT_ACCESS_SECRET,
        expiresIn: process.env.JWT_ACCESS_TTL ?? '15m',
      }),
      // The refresh token carries the subject and nothing else. Everything
      // else — role, active status — is re-read from the database on refresh,
      // so a demotion or a revocation takes effect within one access-token
      // lifetime rather than lingering for the full 90 days.
      this.jwt.signAsync(
        { sub: user.id },
        {
          secret: process.env.JWT_REFRESH_SECRET,
          expiresIn: process.env.JWT_REFRESH_TTL ?? '90d',
        },
      ),
    ]);

    return { accessToken, refreshToken };
  }

  /**
   * Exchanges a refresh token for a fresh pair.
   *
   * NOTE — deliberate simplification: refresh tokens are not rotated against
   * stored state, because there is no token table in the schema. A stolen
   * refresh cookie therefore stays usable until it expires or the account is
   * deactivated. Mitigations in place: httpOnly + Secure + SameSite=Lax,
   * scoped to /api/auth, and isActive re-checked on every refresh. With 30
   * accounts and an admin who knows all of them personally, that is the right
   * trade. Revisit if the user base ever grows past the parish.
   */
  async refresh(refreshToken: string): Promise<{ tokens: IssuedTokens; user: User }> {
    let sub: string;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET,
      });
      sub = payload.sub;
    } catch {
      throw new UnauthorizedException('Phiên đăng nhập đã hết hạn');
    }

    const user = await this.users.findOne({ where: { id: sub } });
    if (!user || !user.isActive) {
      this.logger.warn(`Refresh bị từ chối cho user ${sub}`);
      throw new UnauthorizedException('Tài khoản không còn hiệu lực');
    }

    return { tokens: await this.issueTokens(user), user };
  }

  /** Hashes a password for storage. Used by admin account provisioning. */
  hashPassword(plain: string): Promise<string> {
    return argon2.hash(plain, { type: argon2.argon2id });
  }
}
