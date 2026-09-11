import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../../entities/audit-log.entity';
import { ClassGroup } from '../../entities/class-group.entity';
import { Division } from '../../entities/division.entity';
import { AcademicYearsModule } from '../academic-years/academic-years.module';
import { SessionsModule } from '../sessions/sessions.module';
import { ClassAdminService } from './class-admin.service';
import { ClassesController } from './classes.controller';
import { ClassesService } from './classes.service';

/**
 * AcademicYearsModule is imported for the two questions every write here has
 * to ask: "may this caller read that year" and "is it still open". Both live
 * with the year, not with a second copy in this module.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([ClassGroup, Division, AuditLog]),
    SessionsModule,
    AcademicYearsModule,
  ],
  controllers: [ClassesController],
  providers: [ClassesService, ClassAdminService],
  exports: [ClassesService],
})
export class ClassesModule {}
