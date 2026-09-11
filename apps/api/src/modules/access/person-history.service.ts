import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * ════════════════════════════════════════════════════════════════
 *  "IS THERE ANYTHING BEHIND THIS PERSON YET?"
 * ════════════════════════════════════════════════════════════════
 *
 * The one question that decides whether "xóa" may actually delete a row.
 *
 * This app does not delete people. A child who leaves the parish and a huynh
 * trưởng who steps down are archived: the person stays, their enrolments
 * close, and every attendance record, score and sheet that names them is
 * untouched — those records ARE the register, and a register you can delete
 * from is not a register.
 *
 * But there is one real case a soft archive answers badly: the row typed in
 * thirty seconds ago with the name spelled wrong, which has never been part
 * of anything. Archiving that leaves a permanent ghost in the roster of a
 * parish that has to scroll past it forever, and every year of the register
 * inherits it.
 *
 * So the rule is: A HARD DELETE IS ALLOWED ONLY WHEN THE ANSWER HERE IS
 * EMPTY. Not "when an admin is sure" — the screen asking twice is not the
 * safeguard, this query is. It lists what it found, so the refusal can say
 * WHY rather than "không xóa được".
 *
 * Enrolments are deliberately NOT on the list. A person created with a class
 * has one immediately, and it carries nothing of its own; it is deleted
 * along with them. What matters is whether anything was ever RECORDED
 * against that enrolment, which is what exam_scores and score_snapshots
 * below answer.
 */
@Injectable()
export class PersonHistoryService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Human-readable names of everything that would be orphaned. Empty means a
   * hard delete is safe.
   *
   * One query per table rather than a union: the point of the result is to
   * NAME what is in the way, and six labelled counts are the cheapest thing
   * that can do that. It runs once, on a button nobody presses twice a year.
   */
  async describeHistory(personId: string): Promise<string[]> {
    const rows: Array<[string, number]> = await Promise.all([
      this.count(
        'bảng điểm danh',
        'SELECT COUNT(*) FROM attendance_records WHERE student_id = $1',
        personId,
      ),
      this.count(
        'điểm thi',
        `SELECT COUNT(*) FROM exam_scores es
           JOIN enrollments e ON e.id = es.enrollment_id
          WHERE e.person_id = $1`,
        personId,
      ),
      this.count(
        'điểm đã chốt học kỳ',
        `SELECT COUNT(*) FROM score_snapshots ss
           JOIN enrollments e ON e.id = ss.enrollment_id
          WHERE e.person_id = $1`,
        personId,
      ),
      this.count(
        'nhận xét',
        'SELECT COUNT(*) FROM notes WHERE target_person_id = $1',
        personId,
      ),
      this.count(
        'bí tích đã ghi nhận',
        'SELECT COUNT(*) FROM sacraments WHERE person_id = $1',
        personId,
      ),
      this.count(
        'lịch hẹn',
        'SELECT COUNT(*) FROM appointments WHERE person_id = $1',
        personId,
      ),
      this.count(
        'tài khoản đăng nhập',
        'SELECT COUNT(*) FROM users WHERE person_id = $1',
        personId,
      ),
    ]);

    return rows
      .filter(([, count]) => count > 0)
      .map(([label, count]) => `${count} ${label}`);
  }

  private async count(
    label: string,
    sql: string,
    personId: string,
  ): Promise<[string, number]> {
    const [row] = await this.dataSource.query<Array<{ count: string }>>(sql, [
      personId,
    ]);
    return [label, Number(row?.count ?? 0)];
  }
}
