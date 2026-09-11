import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AcademicYear } from '../../entities/academic-year.entity';
import { AttendanceSetting } from '../../entities/attendance-setting.entity';
import { AttendanceSheet } from '../../entities/attendance-sheet.entity';
import { AuditLog } from '../../entities/audit-log.entity';
import { StudySession } from '../../entities/study-session.entity';
import { SessionFactoryModule } from '../sessions/session-factory.module';
import { AcademicYearsController } from './academic-years.controller';
import { AcademicYearsService } from './academic-years.service';
import { YearCalendarService } from './year-calendar.service';

/**
 * ClassScopeService comes from the @Global AccessModule — the year-visibility
 * rule lives there with every other "may you look at this", not here.
 *
 * SessionFactoryModule, and NOT SessionsModule: the year now builds its own
 * calendar, which needs the one function that freezes a session's four
 * timestamps. SessionsModule imports this module (it asks which year is
 * current), so importing it back would close a cycle — hence the factory
 * living in a module of its own.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      AcademicYear,
      AttendanceSetting,
      AttendanceSheet,
      AuditLog,
      StudySession,
    ]),
    SessionFactoryModule,
  ],
  controllers: [AcademicYearsController],
  providers: [AcademicYearsService, YearCalendarService],
  exports: [AcademicYearsService],
})
export class AcademicYearsModule {}
