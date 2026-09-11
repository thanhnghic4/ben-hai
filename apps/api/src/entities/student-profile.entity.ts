import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { Person } from './person.entity';

/**
 * parentPhone is THE MOST SENSITIVE FIELD in the system.
 *
 * Rules the service layer must enforce (see StudentContactService):
 *  1. It NEVER appears in the default profile payload — callers must hit the
 *     dedicated endpoint GET /students/:id/contact.
 *  2. Conditions: the caller is a catechist + SAME CLASS + CURRENT ACADEMIC
 *     YEAR. Three conditions, not one. Access must EXPIRE with the academic
 *     year — checking "has ever taught this child" would, after five years,
 *     let almost anyone read almost every child's number.
 *  3. Every read goes to SensitiveAccessLog.
 *  4. The "break glass" path: the real scenario is the homeroom catechist
 *     being away, a child feeling unwell, and the division duty officer
 *     needing to call right now. Another catechist may read it if they enter
 *     a reason; the log marks outOfScope=true and notifies the head of the
 *     academic board. Permitted but traceable beats blocked, which would only
 *     push people into reading numbers to each other over Zalo.
 */
@Entity('student_profiles')
export class StudentProfile {
  @PrimaryColumn({ type: 'uuid' })
  personId: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  parentName: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  parentPhone: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  parentRelation: string | null; // e.g. "Cha", "Mẹ", "Người bảo hộ"

  @Column({ type: 'varchar', length: 20, nullable: true })
  altParentPhone: string | null;

  /** Allergies and conditions worth flagging — equally sensitive, same policy as the phone number. */
  @Column({ type: 'text', nullable: true })
  medicalNote: string | null;

  @OneToOne(() => Person, (p) => p.studentProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'person_id' })
  person: Person;
}
