import { MigrationInterface, QueryRunner } from 'typeorm';
import { nanoid } from 'nanoid';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE PARENT PORTAL: ONE NEW SECRET, TWO NEW TICK BOXES
 * ════════════════════════════════════════════════════════════════
 *
 * persons.parent_code       the code on the slip sent home (see Person)
 * enrollments.note_for_year_public   publish this year's assessment
 * exam_scores.note_public            publish this term's exam remark
 *
 * BOTH FLAGS DEFAULT TO FALSE AND THE BACKFILL DOES NOT TOUCH THEM. Every
 * note already in this database was written by somebody who believed only
 * staff would read it, and that belief must survive the deployment that
 * makes publishing possible. Nothing becomes visible to a parent until an
 * adult opens the note and ticks the box.
 *
 * WHY THE CODE IS GENERATED IN TYPESCRIPT and not by a clever DEFAULT:
 * Postgres' random() is a PRNG seeded per session, not a CSPRNG, so
 * `md5(random()::text)` would produce codes that are unguessable-looking and
 * not actually unguessable. nanoid draws from crypto.randomBytes. It is the
 * same generator publicCode already uses, and a migration is allowed to be
 * slow — a thousand round trips once, on a day somebody is watching, buys a
 * property the whole feature rests on.
 */
export class ParentPortal1787734800000 implements MigrationInterface {
  name = 'ParentPortal1787734800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "enrollments" ADD "note_for_year_public" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "exam_scores" ADD "note_public" boolean NOT NULL DEFAULT false`,
    );

    // Added nullable, and it STAYS nullable: catechists are rows in this
    // table too and have no parent portal. NOT NULL would force a code onto
    // every adult in the parish — a credential issued to nobody, which is
    // the kind of thing that is still lying around in five years.
    await queryRunner.query(
      `ALTER TABLE "persons" ADD "parent_code" character varying(24)`,
    );

    /**
     * Only people who have ever been enrolled as a STUDENT. A catechist who
     * once studied here is included — correctly: they may still have a
     * historical record a parent could ask about, and the row is theirs.
     */
    const targets = await queryRunner.query(`
      SELECT DISTINCT p.id
      FROM "persons" p
      JOIN "enrollments" e ON e.person_id = p.id AND e.role = 'STUDENT'
      WHERE p.parent_code IS NULL
    `);

    for (const row of targets as Array<{ id: string }>) {
      // Retried rather than assumed. 16 characters of nanoid collide with
      // probability that rounds to zero at a thousand rows, but "rounds to
      // zero" is not "cannot", and the failure mode of the optimistic
      // version is a migration that dies halfway through with a unique
      // violation and no way to tell which row it was.
      for (let attempt = 0; ; attempt++) {
        const code = nanoid(16);
        const clash = await queryRunner.query(
          `SELECT 1 FROM "persons" WHERE parent_code = $1`,
          [code],
        );
        if ((clash as unknown[]).length === 0) {
          await queryRunner.query(
            `UPDATE "persons" SET parent_code = $1 WHERE id = $2`,
            [code, row.id],
          );
          break;
        }
        if (attempt >= 5) {
          throw new Error(
            `Không sinh được parent_code duy nhất cho person ${row.id}`,
          );
        }
      }
    }

    // Added AFTER the backfill. A unique constraint on a column full of
    // NULLs is legal in Postgres (NULLs do not conflict), so the order is a
    // free choice — and doing it last means the constraint is created once,
    // against finished data, rather than being maintained across a thousand
    // updates.
    await queryRunner.query(
      `ALTER TABLE "persons" ADD CONSTRAINT "UQ_persons_parent_code" UNIQUE ("parent_code")`,
    );
  }

  /**
   * Reversible, and it really does destroy the codes.
   *
   * That is the honest behaviour: down() means the parent portal does not
   * exist, and re-running up() issues fresh codes. Any slip printed before
   * the revert stops working, which is exactly what should happen when the
   * feature is withdrawn — a code that survived a rollback would be a live
   * credential to a page nobody is maintaining.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "persons" DROP CONSTRAINT "UQ_persons_parent_code"`,
    );
    await queryRunner.query(`ALTER TABLE "persons" DROP COLUMN "parent_code"`);
    await queryRunner.query(
      `ALTER TABLE "exam_scores" DROP COLUMN "note_public"`,
    );
    await queryRunner.query(
      `ALTER TABLE "enrollments" DROP COLUMN "note_for_year_public"`,
    );
  }
}
