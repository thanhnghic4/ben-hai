import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { AcademicYear } from './academic-year.entity';

/**
 * One row per academic year. ONLY an admin may edit it.
 *
 * Read when a session is CREATED, then SNAPSHOTTED into StudySession.
 * Editing the config does NOT alter sessions that already exist — this is the
 * single most important property here: an admin lowering onTimeMinutes from
 * 15 to 5 will not rewrite the past of 1000 students.
 *
 * A future extension (per-division or per-class settings) only needs an
 * override table plus a change to the ONE session-creation function. None of
 * the calculation, reporting or attendance-scoring logic has to be touched.
 */
@Entity('attendance_settings')
export class AttendanceSetting {
  @PrimaryColumn({ type: 'uuid' })
  academicYearId: string;

  /** Local Asia/Ho_Chi_Minh time, formatted "HH:mm". */
  @Column({ type: 'varchar', length: 5, default: '08:00' })
  defaultStartTime: string;

  /** Within this window counts as on time. One minute over is LATE and needs a reason. */
  @Column({ type: 'int', default: 15 })
  onTimeMinutes: number;

  /** Once this window closes the QR code stops working — latecomers must be marked manually. */
  @Column({ type: 'int', default: 15 })
  qrWindowMinutes: number;

  /** 0=Sunday … 6=Saturday. The default of 6 locks the sheets at 23:59 on Saturday. */
  @Column({ type: 'int', default: 6 })
  lockWeekday: number;

  @Column({ type: 'varchar', length: 5, default: '23:59' })
  lockTime: string;

  @OneToOne(() => AcademicYear, (a) => a.attendanceSetting)
  @JoinColumn({ name: 'academic_year_id' })
  academicYear: AcademicYear;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
