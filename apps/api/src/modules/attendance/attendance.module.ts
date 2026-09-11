import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttendanceRecord } from '../../entities/attendance-record.entity';
import { AttendanceSheet } from '../../entities/attendance-sheet.entity';
import { AuditLog } from '../../entities/audit-log.entity';
import { ClassGroup } from '../../entities/class-group.entity';
import { AcademicYearsModule } from '../academic-years/academic-years.module';
import { ClassesModule } from '../classes/classes.module';
import { SessionsModule } from '../sessions/sessions.module';
import { AttendanceController } from './attendance.controller';
import { AttendanceWeeksService } from './attendance-weeks.service';
import { AttendanceService } from './attendance.service';

/**
 * ClassScopeService is not imported here: AccessModule is @Global, so the
 * one implementation of "which class may you touch" is shared by every
 * feature rather than reimplemented per module.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      AttendanceSheet,
      AttendanceRecord,
      AuditLog,
      ClassGroup,
    ]),
    SessionsModule,
    ClassesModule,
    AcademicYearsModule,
  ],
  controllers: [AttendanceController],
  providers: [AttendanceService, AttendanceWeeksService],
})
export class AttendanceModule {}
