import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import type { CatechistLevel } from '@benhai/shared';
import { Person } from './person.entity';

@Entity('catechist_profiles')
export class CatechistProfile {
  @PrimaryColumn({ type: 'uuid' })
  personId: string;

  /** Rank: HUYNH_TRUONG or DU_TRUONG — required by the specification. */
  @Column({ type: 'varchar', length: 24 })
  level: CatechistLevel;

  @Column({ type: 'date', nullable: true })
  joinedAt: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @OneToOne(() => Person, (p) => p.catechistProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'person_id' })
  person: Person;
}
