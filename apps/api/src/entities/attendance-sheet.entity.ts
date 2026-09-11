import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, Unique } from 'typeorm';
import type { SheetStatus } from '@benhai/shared';
import { BaseEntity } from './base.entity';
import { StudySession } from './study-session.entity';
import { ClassGroup } from './class-group.entity';
import { User } from './user.entity';
import { AttendanceRecord } from './attendance-record.entity';

/**
 * The attendance sheet for ONE class in ONE session.
 *
 * LIFECYCLE:
 *   OPEN ──(catechist submits)──► SUBMITTED ──┐
 *     │   catechist edits freely               ▼
 *     └──(past lockAt, automatic)───────► LOCKED  → ADMIN/MANAGER only
 *
 * After SUBMITTED even the catechist can no longer edit it — they have to ask
 * a manager.
 */
@Entity('attendance_sheets')
@Unique(['sessionId', 'classGroupId'])
@Index(['status'])
export class AttendanceSheet extends BaseEntity {
  @Column({ type: 'uuid' })
  sessionId: string;

  @Column({ type: 'uuid' })
  classGroupId: string;

  @Column({ type: 'varchar', length: 16, default: 'OPEN' })
  status: SheetStatus;

  @Column({ type: 'uuid', nullable: true })
  submittedById: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  submittedAt: Date | null;

  /**
   * true means the system locked this sheet ITSELF because the catechist
   * forgot to submit.
   *
   * This flag is mandatory: the data in that state is the "everyone absent"
   * default and is entirely untrustworthy. It has to surface in the report to
   * the head of the academic board rather than blend in with sheets that were
   * submitted properly.
   *
   * It goes together with the reminder cron on Thursday morning and 20:00
   * Saturday. Without reminders a handful of classes will auto-lock with junk
   * data every week, and that corrupts the record worse than having no app at
   * all.
   */
  @Column({ type: 'boolean', default: false })
  autoLocked: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  lockedAt: Date | null;

  @ManyToOne(() => StudySession, (s) => s.sheets)
  @JoinColumn({ name: 'session_id' })
  session: StudySession;

  @ManyToOne(() => ClassGroup, (c) => c.attendanceSheets)
  @JoinColumn({ name: 'class_group_id' })
  classGroup: ClassGroup;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'submitted_by_id' })
  submittedBy: User | null;

  @OneToMany(() => AttendanceRecord, (r) => r.sheet)
  records: AttendanceRecord[];
}
