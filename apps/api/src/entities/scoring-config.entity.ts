import { Column, Entity, JoinColumn, ManyToOne, Unique } from 'typeorm';
import type { ScoringPoints } from '@benhai/shared';
import { BaseEntity } from './base.entity';
import { AcademicYear } from './academic-year.entity';

/**
 * The attendance scoring formula. ONLY an admin may edit it.
 *
 * VERSIONED, never edited in place — each admin change creates a new version,
 * so a ScoreSnapshot can still point back at the formula it was computed with.
 *
 * Scores are computed DYNAMICALLY on read (never frozen), unless the term has
 * been closed. See calculateAttendanceScore() in @benhai/shared.
 */
@Entity('scoring_configs')
@Unique(['academicYearId', 'version'])
export class ScoringConfig extends BaseEntity {
  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'int' })
  version: number;

  /** {"PRESENT":3,"LATE":1,"ABSENT_EXCUSED":2,"ABSENT":0} */
  @Column({ type: 'jsonb' })
  points: ScoringPoints;

  @Column({ type: 'float', default: 10 })
  scaleTo: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  effectiveFrom: Date;

  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;

  @ManyToOne(() => AcademicYear, (a) => a.scoringConfigs)
  @JoinColumn({ name: 'academic_year_id' })
  academicYear: AcademicYear;
}
