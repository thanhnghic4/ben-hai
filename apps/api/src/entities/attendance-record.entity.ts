import { Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm';
import type { AttendanceMethod, AttendanceStatus } from '@benhai/shared';
import { BaseEntity } from './base.entity';
import { AttendanceSheet } from './attendance-sheet.entity';
import { Person } from './person.entity';
import { User } from './user.entity';

@Entity('attendance_records')
@Unique(['sheetId', 'studentId'])
@Index(['studentId'])
export class AttendanceRecord extends BaseEntity {
  @Column({ type: 'uuid' })
  sheetId: string;

  @Column({ type: 'uuid' })
  studentId: string;

  /** ABSENT BY DEFAULT — per specification section 2.1. */
  @Column({ type: 'varchar', length: 20, default: 'ABSENT' })
  status: AttendanceStatus;

  @Column({ type: 'varchar', length: 10, nullable: true })
  method: AttendanceMethod | null;

  /**
   * A PHONE'S CLOCK CANNOT BE TRUSTED to decide "late or not".
   * The client stores both: the device time, and the offset it measured while
   * it still had connectivity. On sync the server reconstructs
   * serverCheckInAt, and compares ONLY serverCheckInAt against
   * session.onTimeUntil.
   */
  @Column({ type: 'timestamptz', nullable: true })
  deviceCheckInAt: Date | null;

  @Column({ type: 'int', nullable: true })
  clockOffsetMs: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  serverCheckInAt: Date | null;

  /**
   * THERE IS NO lateReason COLUMN. DO NOT ADD ONE BACK.
   *
   * Lateness carries no justification: a catechist who accepts the reason
   * marks the child PRESENT, so a row that says LATE already IS their
   * verdict (see AttendanceStatus). A reason box next to it would only
   * collect defences of decisions that had already been made — and worse,
   * invite a status to change because someone typed in a box.
   *
   * `note` below is for what happened that day. The teacher's assessment of
   * the child is per ACADEMIC YEAR and lives on Enrollment.noteForYear.
   */

  @Column({ type: 'uuid', nullable: true })
  decidedById: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  /**
   * Drives the merge when two catechists take attendance for one class
   * offline. Merging happens PER STUDENT; on a conflict over the same child
   * the record with the newer clientUpdatedAt wins, and whoever submits sees
   * a warning.
   */
  @Column({ type: 'timestamptz', nullable: true })
  clientUpdatedAt: Date | null;

  @ManyToOne(() => AttendanceSheet, (s) => s.records, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sheet_id' })
  sheet: AttendanceSheet;

  @ManyToOne(() => Person, (p) => p.attendanceRecords)
  @JoinColumn({ name: 'student_id' })
  student: Person;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'decided_by_id' })
  decidedBy: User | null;
}
