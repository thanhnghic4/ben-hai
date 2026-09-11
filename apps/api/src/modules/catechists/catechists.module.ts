import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../../entities/audit-log.entity';
import { CatechistProfile } from '../../entities/catechist-profile.entity';
import { AcademicYear } from '../../entities/academic-year.entity';
import { ClassGroup } from '../../entities/class-group.entity';
import { Enrollment } from '../../entities/enrollment.entity';
import { Person } from '../../entities/person.entity';
import { User } from '../../entities/user.entity';
import { AuthModule } from '../auth/auth.module';
import { SessionsModule } from '../sessions/sessions.module';
import { CatechistsController } from './catechists.controller';
import { CatechistsService } from './catechists.service';

/**
 * AuthModule is imported for ONE thing: AuthService.hashPassword. Hashing
 * belongs where the verification lives — a second argon2 configuration in
 * this module would be a second set of parameters to keep in step, and the
 * day they drifted apart every password issued here would still verify
 * (argon2 encodes its parameters) while being weaker than the ones that did
 * not.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Person,
      CatechistProfile,
      Enrollment,
      ClassGroup,
      AcademicYear,
      User,
      AuditLog,
    ]),
    AuthModule,
    SessionsModule,
  ],
  controllers: [CatechistsController],
  providers: [CatechistsService],
})
export class CatechistsModule {}
