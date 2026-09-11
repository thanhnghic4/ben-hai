import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE CALENDAR MOVES INSIDE THE YEAR IT BELONGS TO
 * ════════════════════════════════════════════════════════════════
 *
 * academic_years.session_weekday   which weekday every week of this year is
 * academic_years.closed_at         when the register was archived
 * academic_years.closed_by_id      who archived it
 *
 * AND A CHANGE OF MEANING, which is the part that needs care:
 * `start_date` and `end_date` used to be a rough marker for "when the year
 * runs", typed once at setup and never used for very much. From here on they
 * are the FIRST WEEK and the LAST WEEK — actual session dates — and every
 * screen enumerates the calendar from them.
 *
 * SO THEY ARE BACKFILLED FROM THE SESSIONS THAT ALREADY EXIST, not left as
 * they are. A year running "01/09 → 31/05" whose lessons are Sundays would
 * otherwise be read as starting on a Tuesday, and the first save of a week
 * off would redraw the whole calendar onto Tuesdays. The sessions are the
 * ground truth here: the parish marked attendance against them.
 *
 * The dominant weekday, not the first session's: one make-up class on a
 * Saturday must not be allowed to redefine the year.
 *
 * A year with NO sessions (created in advance, never drawn) keeps its dates
 * and simply takes the weekday its start date falls on. Nothing is invented.
 */
export class YearOwnsItsWeeks1787900000000 implements MigrationInterface {
  name = 'YearOwnsItsWeeks1787900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "academic_years" ADD "session_weekday" integer NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "academic_years" ADD "closed_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "academic_years" ADD "closed_by_id" uuid`,
    );
    /*
      ON DELETE SET NULL, as everywhere else an actor is referenced: deleting
      an admin account must not take with it the fact that the year was
      closed. The trail keeps the event; it loses only the name.
    */
    await queryRunner.query(
      `ALTER TABLE "academic_years" ADD CONSTRAINT "FK_academic_years_closed_by"
         FOREIGN KEY ("closed_by_id") REFERENCES "users"("id")
         ON DELETE SET NULL ON UPDATE NO ACTION`,
    );

    // Step 1 — the honest default for a year nobody drew a calendar for.
    await queryRunner.query(
      `UPDATE "academic_years" SET "session_weekday" = EXTRACT(DOW FROM "start_date")::int`,
    );

    // Step 2 — the years that DO have sessions state their own shape.
    await queryRunner.query(`
      WITH tally AS (
        SELECT s.academic_year_id,
               EXTRACT(DOW FROM s.date)::int AS dow,
               COUNT(*) AS n
          FROM study_sessions s
         GROUP BY 1, 2
      ), best AS (
        SELECT DISTINCT ON (academic_year_id) academic_year_id, dow
          FROM tally
         ORDER BY academic_year_id, n DESC, dow ASC
      ), bounds AS (
        SELECT s.academic_year_id,
               b.dow,
               MIN(s.date) AS first_date,
               MAX(s.date) AS last_date
          FROM study_sessions s
          JOIN best b ON b.academic_year_id = s.academic_year_id
         WHERE EXTRACT(DOW FROM s.date)::int = b.dow
         GROUP BY 1, 2
      )
      UPDATE "academic_years" y
         SET "session_weekday" = bounds.dow,
             "start_date"      = bounds.first_date,
             "end_date"        = bounds.last_date
        FROM bounds
       WHERE bounds.academic_year_id = y.id
    `);
  }

  /**
   * Down drops the three columns. It does NOT put the old start/end dates
   * back, because they are gone — the new ones are session dates read out of
   * the calendar, and the rough markers they replaced were never recorded
   * anywhere else. Rolling back leaves a year whose dates are its first and
   * last week, which the old code reads as a perfectly valid range.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "academic_years" DROP CONSTRAINT "FK_academic_years_closed_by"`,
    );
    await queryRunner.query(`ALTER TABLE "academic_years" DROP COLUMN "closed_by_id"`);
    await queryRunner.query(`ALTER TABLE "academic_years" DROP COLUMN "closed_at"`);
    await queryRunner.query(
      `ALTER TABLE "academic_years" DROP COLUMN "session_weekday"`,
    );
  }
}
