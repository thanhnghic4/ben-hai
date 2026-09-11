import { Column, Entity, JoinColumn, ManyToOne, Unique } from 'typeorm';
import type { Term } from '@benhai/shared';
import { BaseEntity } from './base.entity';
import { Enrollment } from './enrollment.entity';
import { ScoringConfig } from './scoring-config.entity';

/**
 * A snapshot of attendance scores taken when an ADMIN hits "Close the term".
 *
 * Why it exists: once the academic board has PRINTED report cards for parents,
 * an admin changing the formula a month later would leave the numbers on
 * screen disagreeing with the numbers on paper. With this table the profile
 * shows the CLOSED number labelled "Closed on 15/01/2026", while the number
 * recomputed under the current formula remains viewable too. Both are
 * available: dynamic by default, frozen when it matters.
 */
@Entity('score_snapshots')
@Unique(['enrollmentId', 'term'])
export class ScoreSnapshot extends BaseEntity {
  @Column({ type: 'uuid' })
  enrollmentId: string;

  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'enum', enum: ['TERM_1', 'TERM_2'] })
  term: Term;

  @Column({ type: 'float' })
  earnedPoints: number;

  @Column({ type: 'float' })
  maxPoints: number;

  @Column({ type: 'float' })
  scaledScore: number;

  @Column({ type: 'int' })
  sessionCount: number;

  /** Traces back to exactly which formula version was used. */
  @Column({ type: 'uuid' })
  configId: string;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  closedAt: Date;

  @ManyToOne(() => Enrollment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'enrollment_id' })
  enrollment: Enrollment;

  @ManyToOne(() => ScoringConfig)
  @JoinColumn({ name: 'config_id' })
  config: ScoringConfig;
}
