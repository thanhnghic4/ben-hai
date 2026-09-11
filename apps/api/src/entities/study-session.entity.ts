import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, Unique } from 'typeorm';
import type { SessionType } from '@benhai/shared';
import { BaseEntity } from './base.entity';
import { AcademicYear } from './academic-year.entity';
import { AttendanceSheet } from './attendance-sheet.entity';

/**
 * One study session for the whole youth group (one per Sunday).
 *
 * ═══ THE MOST IMPORTANT DETAIL IN THE ENTIRE SCHEMA ═══
 * The four timestamps below are a SNAPSHOT of the rules as they stood when
 * the session was created — they are never recomputed from the current
 * AttendanceSetting.
 *
 * Why: configuration is HISTORICAL FACT. If an admin sets 15 minutes in
 * September and changes it to 5 in March, a student marked "late" back in
 * September must stay late under the rule that applied then. Computing this
 * dynamically would let a single config change rewrite the past of all 1000
 * students.
 *
 * Re-applying the current config to a session is allowed, but ONLY while that
 * session has not started yet.
 */
@Entity('study_sessions')
@Unique(['academicYearId', 'date'])
@Index(['date'])
export class StudySession extends BaseEntity {
  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'varchar', length: 16, default: 'REGULAR' })
  sessionType: SessionType;

  @Column({ type: 'varchar', length: 200, nullable: true })
  title: string | null; // e.g. "Chúa nhật XXIV Thường niên"

  @Column({ type: 'timestamptz' })
  startAt: Date;

  /** startAt + onTimeMinutes. Past this point it is LATE and needs a reason. */
  @Column({ type: 'timestamptz' })
  onTimeUntil: Date;

  /** QR scanning deadline — latecomers cannot check in by QR. */
  @Column({ type: 'timestamptz' })
  qrUntil: Date;

  /** 23:59 on the following Saturday — every sheet for this session auto-locks. */
  @Column({ type: 'timestamptz' })
  lockAt: Date;

  /** When sessionType is CANCELLED, this session is EXCLUDED FROM ALL SCORING. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  cancelReason: string | null;

  @ManyToOne(() => AcademicYear, (a) => a.studySessions)
  @JoinColumn({ name: 'academic_year_id' })
  academicYear: AcademicYear;

  @OneToMany(() => AttendanceSheet, (s) => s.session)
  sheets: AttendanceSheet[];
}
