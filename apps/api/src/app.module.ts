import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { dataSourceOptions } from './config/data-source';
import { AccessModule } from './modules/access/access.module';
import { AcademicYearsModule } from './modules/academic-years/academic-years.module';
import { AuthModule } from './modules/auth/auth.module';
import { JwtAuthGuard } from './modules/auth/jwt-auth.guard';
import { RolesGuard } from './modules/auth/roles.guard';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { CatechistsModule } from './modules/catechists/catechists.module';
import { ClassesModule } from './modules/classes/classes.module';
import { ParentModule } from './modules/parent/parent.module';
import { StudentsModule } from './modules/students/students.module';
import { HealthModule } from './modules/health/health.module';
import { SessionsModule } from './modules/sessions/sessions.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),

    TypeOrmModule.forRoot({
      ...dataSourceOptions,
      // The database is allowed to sleep (README decision #10). If the app
      // boots while Neon is suspended, the first connection attempt can fail
      // outright — retry instead of crash-looping the container.
      retryAttempts: 10,
      retryDelay: 3_000,
    }),

    /**
     * Per IP — and the church WiFi is one IP for all thirty catechists, so this
     * is a parish-wide budget, not a per-person one. On arrival each phone
     * spends roughly five requests (refresh, my-classes, current session, open
     * sheet, first push), which put a normal Sunday at ~150 and the old limit
     * of 120 below it.
     *
     * Attendance itself costs almost nothing here: the sheet syncs as a single
     * batched request, not one per child (see pushRows in attendance-api.ts).
     */
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 600 }]),

    AuthModule,
    AccessModule,
    AcademicYearsModule,
    HealthModule,
    SessionsModule,
    AttendanceModule,
    ClassesModule,
    StudentsModule,
    CatechistsModule,
    ParentModule,
  ],
  providers: [
    // Order matters: throttle before authenticating, authenticate before
    // checking roles. Registering the auth guard globally means an endpoint
    // fails closed if someone forgets to protect it — opting out is explicit,
    // via @Public().
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
