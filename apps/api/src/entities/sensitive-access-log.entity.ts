import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Person } from './person.entity';
import { User } from './user.entity';

/**
 * A dedicated log for reads of parent phone numbers and medical notes.
 *
 * outOfScope = true marks a "break glass" access: a catechist who does not
 * run that class but needs to make an urgent call (the homeroom catechist is
 * away, a child is unwell). Permitted, but recorded and reported to the head
 * of the academic board.
 *
 * The point is not to cast suspicion on anyone; it is so that if something
 * goes wrong, "who pulled this number?" has an answer.
 */
@Entity('sensitive_access_logs')
@Index(['personId'])
@Index(['viewerId', 'createdAt'])
export class SensitiveAccessLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  personId: string;

  @Column({ type: 'uuid' })
  viewerId: string;

  @Column({ type: 'varchar', length: 40, default: 'parentPhone' })
  field: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  reason: string | null;

  @Column({ type: 'boolean', default: false })
  outOfScope: boolean;

  @ManyToOne(() => Person)
  @JoinColumn({ name: 'person_id' })
  person: Person;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'viewer_id' })
  viewer: User;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
