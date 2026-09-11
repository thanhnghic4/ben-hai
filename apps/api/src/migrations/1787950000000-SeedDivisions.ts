import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE FIVE NGÀNH, SO THAT A CLASS CAN BE CREATED AT ALL
 * ════════════════════════════════════════════════════════════════
 *
 * `divisions` has existed since the first migration and has never been
 * filled by anything except the development seed. That was harmless while
 * nothing in the app could create a class; it stops being harmless the
 * moment there is a screen for it, because the ngành is a required foreign
 * key picked from a list — and on a fresh production database that list is
 * empty. The first thing a parish would meet is a form with nothing in its
 * only dropdown.
 *
 * These five are the standard Thiếu Nhi Thánh Thể ngành, in the order they
 * are always read. `display_order` is what the class list sorts by, so it is
 * the reason Chiên Con appears above Hiệp Sĩ rather than alphabetically.
 *
 * ON CONFLICT DO NOTHING against the unique name: a database that already
 * has "Thiếu Nhi" (every development machine, and this parish's own) keeps
 * the row it has, with its id and every class already pointing at it. This
 * migration must not renumber anything that exists.
 */
const DIVISIONS: [string, number][] = [
  ['Chiên Con', 1],
  ['Ấu Nhi', 2],
  ['Thiếu Nhi', 3],
  ['Nghĩa Sĩ', 4],
  ['Hiệp Sĩ', 5],
];

export class SeedDivisions1787950000000 implements MigrationInterface {
  name = 'SeedDivisions1787950000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [name, order] of DIVISIONS) {
      await queryRunner.query(
        `INSERT INTO "divisions" ("name", "display_order")
         VALUES ($1, $2)
         ON CONFLICT ("name") DO NOTHING`,
        [name, order],
      );
    }
  }

  /**
   * Down removes ONLY the ngành that no class points at.
   *
   * A blanket delete would fail on the foreign key anyway, but failing is not
   * the point: rolling this back must not be able to take a parish's classes
   * with it, and "delete the rows nothing is using" is the only version of
   * undo that is safe to run at all.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "divisions" d
        WHERE d."name" = ANY($1)
          AND NOT EXISTS (
            SELECT 1 FROM "class_groups" c WHERE c."division_id" = d."id"
          )`,
      [DIVISIONS.map(([name]) => name)],
    );
  }
}
