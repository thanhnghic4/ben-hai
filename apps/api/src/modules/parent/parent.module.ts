import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AcademicYear } from '../../entities/academic-year.entity';
import { Person } from '../../entities/person.entity';
import { ScoringConfig } from '../../entities/scoring-config.entity';
import { SessionsModule } from '../sessions/sessions.module';
import { ParentController } from './parent.controller';
import { ParentGuard } from './parent-session';
import { ParentService } from './parent.service';

/**
 * No ClassScopeService here, and its absence is the point: there is no class
 * scope to resolve when the caller is a parent holding one child's code.
 * Entitlement is the cookie, and what it entitles them to is one person id.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Person, AcademicYear, ScoringConfig]),
    SessionsModule,
    // Secrets are passed per sign/verify call (parentSecret()), never
    // registered here — the same shape AuthModule uses, and what keeps the
    // parent secret from becoming this module's default for anything else.
    JwtModule.register({}),
  ],
  controllers: [ParentController],
  providers: [ParentService, ParentGuard],
})
export class ParentModule {}
