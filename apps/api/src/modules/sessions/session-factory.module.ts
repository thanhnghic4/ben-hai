import { Module } from '@nestjs/common';
import { SessionFactoryService } from './session-factory.service';

/**
 * A module for ONE provider, and it exists to break a cycle.
 *
 * SessionsModule depends on AcademicYearsModule ("which year is it"), and
 * AcademicYearsModule now builds the calendar when a year is created — which
 * needs the snapshot factory that lives here. Importing SessionsModule back
 * would close the loop.
 *
 * SessionFactoryService itself depends on nothing but Luxon, so lifting it
 * into its own module costs a file and lets both sides import the ONE place
 * that freezes a session's four timestamps. Copying it would be the
 * alternative, and two copies of that function is exactly how an admin's
 * config change ends up applying to September in one code path and not the
 * other.
 */
@Module({
  providers: [SessionFactoryService],
  exports: [SessionFactoryService],
})
export class SessionFactoryModule {}
