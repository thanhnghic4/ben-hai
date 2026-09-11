import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AcademicYear } from '../../entities/academic-year.entity';
import { AuditLog } from '../../entities/audit-log.entity';
import { ClassGroup } from '../../entities/class-group.entity';
import { Enrollment } from '../../entities/enrollment.entity';
import { Person } from '../../entities/person.entity';
import { Sacrament } from '../../entities/sacrament.entity';
import { ScoringConfig } from '../../entities/scoring-config.entity';
import { SensitiveAccessLog } from '../../entities/sensitive-access-log.entity';
import { StudentProfile } from '../../entities/student-profile.entity';
import { SessionsModule } from '../sessions/sessions.module';
import { StudentsController } from './students.controller';
import { StudentRosterService } from './student-roster.service';
import { StudentsService } from './students.service';

/**
 * ClassScopeService arrives through the @Global AccessModule — the one
 * implementation of "which class may you touch", shared rather than
 * reimplemented here.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Person,
      StudentProfile,
      Enrollment,
      ClassGroup,
      Sacrament,
      AcademicYear,
      ScoringConfig,
      AuditLog,
      SensitiveAccessLog,
    ]),
    SessionsModule,
  ],
  controllers: [StudentsController],
  providers: [StudentsService, StudentRosterService],
})
export class StudentsModule {}
