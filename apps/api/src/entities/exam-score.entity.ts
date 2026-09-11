import { Column, Entity, JoinColumn, ManyToOne, Unique } from 'typeorm';
import type { Term } from '@benhai/shared';
import { BaseEntity } from './base.entity';
import { Enrollment } from './enrollment.entity';
import { User } from './user.entity';

/** Term 1 / term 2 exam score. Hanging it off Enrollment scopes it to the academic year automatically. */
@Entity('exam_scores')
@Unique(['enrollmentId', 'term'])
export class ExamScore extends BaseEntity {
  @Column({ type: 'uuid' })
  enrollmentId: string;

  @Column({ type: 'enum', enum: ['TERM_1', 'TERM_2'] })
  term: Term;

  @Column({ type: 'float' })
  score: number;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  /** Whether `note` is shown on the parent portal. Same rule, and the same reason for defaulting to false, as Enrollment.noteForYearPublic. */
  @Column({ type: 'boolean', default: false })
  notePublic: boolean;

  @Column({ type: 'uuid', nullable: true })
  enteredById: string | null;

  @ManyToOne(() => Enrollment, (e) => e.examScores, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'enrollment_id' })
  enrollment: Enrollment;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'entered_by_id' })
  enteredBy: User | null;
}
