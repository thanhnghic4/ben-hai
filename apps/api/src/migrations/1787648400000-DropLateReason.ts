import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * ════════════════════════════════════════════════════════════════
 *  LATENESS STOPS CARRYING A REASON
 * ════════════════════════════════════════════════════════════════
 *
 * LATE_EXCUSED and LATE_UNEXCUSED collapse into one LATE, and the
 * late_reason column goes with them. Why, in full, is in AttendanceStatus:
 * a catechist who accepts the reason marks the child PRESENT, which leaves
 * "excused late" describing nothing anybody records.
 *
 * THE MAPPING IS SCORE-PRESERVING, which is the whole reason it is safe to
 * run over real attendance:
 *
 *   LATE_EXCUSED   → PRESENT   both scored 3, and "the catechist accepted it"
 *                              is exactly what PRESENT now means
 *   LATE_UNEXCUSED → LATE      both scored 1
 *
 * No child's attendance score changes by a single point. That matters more
 * than tidiness here — a term's marks may already have been read out.
 *
 * Statuses are varchar precisely so that this is an UPDATE and not an
 * ALTER TYPE (decision #2). This is that decision being cashed in.
 */
export class DropLateReason1787648400000 implements MigrationInterface {
  name = 'DropLateReason1787648400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "attendance_records" SET "status" = 'PRESENT' WHERE "status" = 'LATE_EXCUSED'`,
    );
    await queryRunner.query(
      `UPDATE "attendance_records" SET "status" = 'LATE' WHERE "status" = 'LATE_UNEXCUSED'`,
    );

    /**
     * The reasons already typed are moved into `note` rather than deleted.
     * They were written by a catechist about a real child on a real Sunday;
     * dropping the column with the text still in it would destroy the only
     * copy. Prefixed so that a note that reads oddly later can be traced to
     * the field it came from.
     */
    await queryRunner.query(
      `UPDATE "attendance_records"
          SET "note" = CASE
                WHEN "note" IS NULL OR "note" = '' THEN 'Lý do trễ (cũ): ' || "late_reason"
                ELSE "note" || E'\\nLý do trễ (cũ): ' || "late_reason"
              END
        WHERE "late_reason" IS NOT NULL AND "late_reason" <> ''`,
    );

    await queryRunner.query(
      `ALTER TABLE "attendance_records" DROP COLUMN "late_reason"`,
    );

    /**
     * The versioned scoring formulas hold the old keys in jsonb. A config
     * left with LATE_UNEXCUSED and no LATE would score every latecomer 0 —
     * silently, because `config.points[status] ?? 0` has no way to tell a
     * missing key from a deliberate zero.
     */
    await queryRunner.query(
      `UPDATE "scoring_configs"
          SET "points" = ("points" - 'LATE_EXCUSED' - 'LATE_UNEXCUSED')
                         || jsonb_build_object(
                              'LATE',
                              COALESCE(("points"->>'LATE_UNEXCUSED')::numeric, 1)
                            )
        WHERE "points" ? 'LATE_UNEXCUSED' OR "points" ? 'LATE_EXCUSED'`,
    );
  }

  /**
   * IRREVERSIBLE IN PART, and saying so is the point.
   *
   * Every LATE becomes LATE_UNEXCUSED again, but the rows that were
   * LATE_EXCUSED are now indistinguishable from children who were simply on
   * time — that distinction no longer exists anywhere. The reasons come back
   * only as text inside `note`. Roll forward, not back.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "attendance_records" ADD "late_reason" character varying(500)`,
    );
    await queryRunner.query(
      `UPDATE "attendance_records" SET "status" = 'LATE_UNEXCUSED' WHERE "status" = 'LATE'`,
    );
    await queryRunner.query(
      `UPDATE "scoring_configs"
          SET "points" = ("points" - 'LATE')
                         || jsonb_build_object(
                              'LATE_EXCUSED', 3,
                              'LATE_UNEXCUSED',
                              COALESCE(("points"->>'LATE')::numeric, 1)
                            )
        WHERE "points" ? 'LATE'`,
    );
  }
}
