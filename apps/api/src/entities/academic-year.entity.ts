import { Column, Entity, OneToMany, OneToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { ClassGroup } from './class-group.entity';
import { Enrollment } from './enrollment.entity';
import { StudySession } from './study-session.entity';
import { AttendanceSetting } from './attendance-setting.entity';
import { ScoringConfig } from './scoring-config.entity';

/** The academic year — the spine of the whole system. Every business record hangs off it. */
@Entity('academic_years')
export class AcademicYear extends BaseEntity {
  @Column({ type: 'varchar', length: 20, unique: true })
  name: string; // "2025-2026"

  /**
   * TUẦN BẮT ĐẦU — the date of the year's FIRST week, not a rough marker for
   * when the year begins. Together with `endDate` and `sessionWeekday` it IS
   * the calendar: every study_session in the year is one of the dates this
   * range enumerates.
   *
   * Stated once when the year is created and never editable afterwards.
   * Moving it would add or drop weeks from the denominator of every
   * attendance score in the year, silently, long after classes started
   * marking against them.
   */
  @Column({ type: 'date' })
  startDate: string;

  /** TUẦN KẾT THÚC — the date of the last week, on the same weekday. Also fixed. */
  @Column({ type: 'date' })
  endDate: string;

  /**
   * 0 = Sunday … 6 = Saturday — the JavaScript convention used everywhere in
   * this app, including AttendanceSetting.lockWeekday.
   *
   * Derived from `startDate` at creation and stored, because it is what the
   * range MEANS and re-deriving it in every caller is how two of them end up
   * disagreeing. The parish has moved the lesson to a Saturday before, which
   * is why this is a column and not a constant.
   */
  @Column({ type: 'int', default: 0 })
  sessionWeekday: number;

  @Column({ type: 'boolean', default: false })
  isCurrent: boolean;

  /**
   * ════════════════════════════════════════════════════════════════
   *  THE CLOSED YEAR — AN ARCHIVE, NOT A DELETED THING
   * ════════════════════════════════════════════════════════════════
   *
   * Set when the academic board declares the year over. From that moment the
   * year is READ ONLY: every sheet in it is locked, its weeks off can no
   * longer be edited, and nothing may write attendance into it — not the
   * catechist, not the manager's override, nobody. What is left is the
   * complete register, exactly as it stood on the last day, which is the
   * whole reason the parish keeps it.
   *
   * It is deliberately NOT tied to `isCurrent`. A parish finishes in May and
   * does not create September's year until August; if closing forced the
   * current flag off, every screen in the app would spend the summer saying
   * there is no academic year. So a closed year may still be the current one
   * — it simply cannot be written to.
   */
  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  closedById: string | null;

  /**
   * Once a term is closed, attendance scores display the snapshotted numbers.
   * Reason: once the academic board has PRINTED report cards and handed them
   * to parents, an admin changing the formula a month later would leave the
   * numbers on screen disagreeing with the numbers on paper.
   */
  @Column({ type: 'timestamptz', nullable: true })
  term1ClosedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  term2ClosedAt: Date | null;

  @OneToMany(() => ClassGroup, (c) => c.academicYear)
  classGroups: ClassGroup[];

  @OneToMany(() => Enrollment, (e) => e.academicYear)
  enrollments: Enrollment[];

  @OneToMany(() => StudySession, (s) => s.academicYear)
  studySessions: StudySession[];

  @OneToOne(() => AttendanceSetting, (a) => a.academicYear)
  attendanceSetting: AttendanceSetting;

  @OneToMany(() => ScoringConfig, (s) => s.academicYear)
  scoringConfigs: ScoringConfig[];
}
