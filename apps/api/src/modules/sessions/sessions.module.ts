import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AcademicYear } from '../../entities/academic-year.entity';
import { AcademicYearsModule } from '../academic-years/academic-years.module';
import { AuditLog } from '../../entities/audit-log.entity';
import { AttendanceSetting } from '../../entities/attendance-setting.entity';
import { StudySession } from '../../entities/study-session.entity';
import { SessionFactoryModule } from './session-factory.module';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  imports: [
    AcademicYearsModule,
    SessionFactoryModule,
    TypeOrmModule.forFeature([
      StudySession,
      AcademicYear,
      AttendanceSetting,
      // Cancelling a session is audited like every other privileged write.
      AuditLog,
    ]),
  ],
  controllers: [SessionsController],
  providers: [SessionsService],
  exports: [SessionsService],
})
export class SessionsModule {}
