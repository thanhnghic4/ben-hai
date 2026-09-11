import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../../entities/user.entity';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

/**
 * Global so that JwtService is available to the globally registered
 * JwtAuthGuard without every feature module having to import it.
 *
 * No default secret is registered here on purpose: each sign and verify call
 * names the secret it wants, because the access and refresh tokens use
 * DIFFERENT secrets. Sharing one secret would let a refresh token be
 * presented as an access token.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([User]), JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
