import { Column, Entity, JoinColumn, OneToOne } from 'typeorm';
import type { UserRole } from '@benhai/shared';
import { BaseEntity } from './base.entity';
import { Person } from './person.entity';

/**
 * Kept separate from Person: a great many people have a profile but NO
 * account (none of the 1000 students ever log in).
 */
@Entity('users')
export class User extends BaseEntity {
  @Column({ type: 'uuid', unique: true })
  personId: string;

  @Column({ type: 'varchar', length: 50, unique: true })
  username: string;

  @Column({ type: 'varchar', length: 255 })
  passwordHash: string;

  /**
   * THERE IS DELIBERATELY NO pinHash HERE. DO NOT ADD ONE BACK.
   *
   * The 6-digit Sunday-morning PIN exists (thirty catechists opening the app
   * once a week WILL forget their passwords), but it never reaches the
   * server. It is a LOCAL UNLOCK: on the device it derives a key that
   * decrypts the session cached in IndexedDB.
   *
   * Why not here: verifying the PIN server-side would require a network round
   * trip to unlock, which contradicts the rule that attendance works with no
   * connectivity at all (see offline-db.ts). The catechist standing in the
   * churchyard at 8am on weak 4G must be able to get in.
   *
   * The trade this makes: a 6-digit PIN protecting locally encrypted data can
   * be brute-forced offline by whoever holds the phone, so the key derivation
   * on the client must be deliberately slow. That trade is proportionate
   * because the offline cache holds only saint names, full names and photos
   * for one class — parentPhone and medicalNote are never cached (see
   * StudentProfile and CachedStudent).
   */

  @Column({ type: 'varchar', length: 16 })
  role: UserRole;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'boolean', default: true })
  mustChangePassword: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  lastLoginAt: Date | null;

  @OneToOne(() => Person, (p) => p.user)
  @JoinColumn({ name: 'person_id' })
  person: Person;
}
