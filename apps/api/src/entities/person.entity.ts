import { Column, Entity, Index, OneToMany, OneToOne } from 'typeorm';
import type { Gender, PersonStatus } from '@benhai/shared';
import { BaseEntity } from './base.entity';
import { StudentProfile } from './student-profile.entity';
import { CatechistProfile } from './catechist-profile.entity';
import { User } from './user.entity';
import { Enrollment } from './enrollment.entity';
import { Appointment } from './appointment.entity';
import { Sacrament } from './sacrament.entity';
import { AttendanceRecord } from './attendance-record.entity';
import { Note } from './note.entity';

/**
 * A UNIFIED TABLE covering both students and catechists.
 *
 * The reason for unifying is NOT "a du truong is last year's student"
 * (that is wrong — a du truong is an assistant catechist). The real reason
 * is that Sacrament and Note apply to BOTH kinds of person. Splitting into
 * students/catechists would force those two tables onto a polymorphic key
 * (target_type + target_id) — something Postgres cannot enforce referential
 * integrity on, and one day you would find a note pointing at an ID that
 * does not exist.
 *
 * Attributes specific to each kind live in an extension profile table.
 * One person MAY hold both profiles (a Hiep Si who is still a student while
 * also assisting with a younger class).
 */
@Entity('persons')
@Index(['fullName'])
@Index(['status'])
export class Person extends BaseEntity {
  /**
   * The code printed on the QR card. Immutable and unguessable (a 12-character
   * nanoid). Rotatable if a student loses their card.
   *
   * Defence against cheating (borrowing a friend's card) does NOT come from
   * cryptography but from the UI: right after a scan the screen shows the
   * photo, saint name and full name, and the catechist confirms only after
   * looking at the child's face.
   */
  @Column({ type: 'varchar', length: 24, unique: true })
  publicCode: string;

  /**
   * THE CODE ON THE PARENT'S SLIP. A DIFFERENT SECRET FROM publicCode.
   *
   * Reusing publicCode here would have cost nothing to build and would have
   * been wrong for one concrete reason: that code is on a card hanging round
   * a child's neck in the churchyard every Sunday. Any classmate who
   * photographs it would then be able to read that child's attendance,
   * marks and published remarks. Worse, publicCode is a WRITE key — it is
   * what a catechist scans to check somebody in — and a credential that both
   * writes attendance and reads the record has no safe place to be printed.
   *
   * So: this one goes on the slip handed to the parent, that one stays on
   * the child's card, and losing either costs only itself. 16 characters of
   * nanoid, ~95 bits — not guessable, and never the whole defence anyway
   * (ParentController is throttled, and what it can return is thin by
   * construction — see parent.ts in the shared package).
   *
   * Nullable because catechists are Persons too and have no parent portal.
   * Rotated by an admin from the profile screen; the previous code dies the
   * moment the new one is written, which is the answer to "phụ huynh làm
   * mất phiếu" and to a family where somebody should no longer have it.
   */
  @Column({ type: 'varchar', length: 24, unique: true, nullable: true })
  parentCode: string | null;

  @Column({ type: 'varchar', length: 100 })
  saintName: string;

  @Column({ type: 'varchar', length: 150 })
  fullName: string;

  /** Upload only arrives in phase 2, but the column exists now to avoid a second migration. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  avatarUrl: string | null;

  @Column({ type: 'enum', enum: ['MALE', 'FEMALE'] })
  gender: Gender;

  @Column({ type: 'date', nullable: true })
  dateOfBirth: string | null;

  @Column({ type: 'varchar', length: 16, default: 'ACTIVE' })
  status: PersonStatus;

  @Column({ type: 'text', nullable: true })
  generalNote: string | null;

  @OneToOne(() => StudentProfile, (p) => p.person)
  studentProfile: StudentProfile | null;

  @OneToOne(() => CatechistProfile, (p) => p.person)
  catechistProfile: CatechistProfile | null;

  @OneToOne(() => User, (u) => u.person)
  user: User | null;

  @OneToMany(() => Enrollment, (e) => e.person)
  enrollments: Enrollment[];

  @OneToMany(() => Appointment, (a) => a.person)
  appointments: Appointment[];

  @OneToMany(() => Sacrament, (s) => s.person)
  sacraments: Sacrament[];

  @OneToMany(() => AttendanceRecord, (r) => r.student)
  attendanceRecords: AttendanceRecord[];

  @OneToMany(() => Note, (n) => n.targetPerson)
  notesReceived: Note[];
}
