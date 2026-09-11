import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, Unique } from 'typeorm';
import type { EnrollmentRole, EnrollmentStatus } from '@benhai/shared';
import { BaseEntity } from './base.entity';
import { Person } from './person.entity';
import { AcademicYear } from './academic-year.entity';
import { ClassGroup } from './class-group.entity';
import { ExamScore } from './exam-score.entity';

/**
 * THE CENTRAL TABLE OF THE SYSTEM.
 * One table answers all four questions:
 *   - which class a student belongs to
 *   - who the homeroom catechist is (isPrimary = true)
 *   - which assistant catechists are assigned
 *   - the complete per-academic-year history of students and catechists alike
 *
 * A year a student sits out is represented by the ABSENCE of a row — there is
 * no SKIPPED enum value. The profile page detects gaps between consecutive
 * academic years and renders "2027-2028: did not attend". This avoids
 * fabricating empty rows for every year.
 */
@Entity('enrollments')
@Unique(['personId', 'academicYearId', 'classGroupId', 'role'])
@Index(['academicYearId', 'classGroupId'])
@Index(['personId'])
export class Enrollment extends BaseEntity {
  @Column({ type: 'uuid' })
  personId: string;

  @Column({ type: 'uuid' })
  academicYearId: string;

  /** NULL for catechists with no class (the parish priest, youth-group head, head of the academic board). */
  @Column({ type: 'uuid', nullable: true })
  classGroupId: string | null;

  @Column({ type: 'varchar', length: 16 })
  role: EnrollmentRole;

  /** true means homeroom catechist. Unused for STUDENT. */
  @Column({ type: 'boolean', default: false })
  isPrimary: boolean;

  @Column({ type: 'varchar', length: 20, default: 'ENROLLED' })
  status: EnrollmentStatus;

  /**
   * REQUIRED for attendance scoring to be correct.
   * A student who leaves in November is measured only over the sessions in
   * this window. Using the year's total session count would score them 0 for
   * sessions where they were no longer a student at all.
   * See selectScorableSessions() in the shared package.
   */
  @Column({ type: 'date' })
  effectiveFrom: string;

  @Column({ type: 'date', nullable: true })
  effectiveTo: string | null;

  /** Why they left: dropped out, transferred parish, or was retained. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  reason: string | null;

  /** A note scoped to this academic year — the "per-year note" field. */
  @Column({ type: 'text', nullable: true })
  noteForYear: string | null;

  /**
   * Whether noteForYear is shown on the parent portal.
   *
   * DEFAULT FALSE, AND THE DEFAULT IS THE WHOLE DESIGN. Every note written
   * before this column existed stays private, and every note written after
   * it stays private until somebody deliberately ticks the box. The
   * alternative — publishing by default with an opt-out — would have made
   * the migration itself the disclosure event, retroactively republishing
   * years of notes written by people who were promised the opposite.
   */
  @Column({ type: 'boolean', default: false })
  noteForYearPublic: boolean;

  @ManyToOne(() => Person, (p) => p.enrollments)
  @JoinColumn({ name: 'person_id' })
  person: Person;

  @ManyToOne(() => AcademicYear, (a) => a.enrollments)
  @JoinColumn({ name: 'academic_year_id' })
  academicYear: AcademicYear;

  @ManyToOne(() => ClassGroup, (c) => c.enrollments, { nullable: true })
  @JoinColumn({ name: 'class_group_id' })
  classGroup: ClassGroup | null;

  @OneToMany(() => ExamScore, (s) => s.enrollment)
  examScores: ExamScore[];
}
