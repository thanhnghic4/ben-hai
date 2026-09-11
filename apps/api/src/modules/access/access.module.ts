import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Enrollment } from '../../entities/enrollment.entity';
import { ClassScopeService } from './class-scope.service';
import { PersonHistoryService } from './person-history.service';

/**
 * Global because both things here answer questions EVERY feature asks:
 * "which class may you touch" and "is there anything behind this person".
 * A second copy of either is a second answer.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Enrollment])],
  providers: [ClassScopeService, PersonHistoryService],
  exports: [ClassScopeService, PersonHistoryService],
})
export class AccessModule {}
