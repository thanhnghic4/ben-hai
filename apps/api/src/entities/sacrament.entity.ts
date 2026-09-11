import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { SacramentType } from '@benhai/shared';
import { BaseEntity } from './base.entity';
import { Person } from './person.entity';

/**
 * A sacrament — recorded for BOTH students and catechists.
 * This is one of the two main reasons the persons table is unified.
 *
 * Having a dedicated table turns "who is eligible for Confirmation this year"
 * into a single query instead of reading through the paper register by hand.
 */
@Entity('sacraments')
@Index(['personId'])
@Index(['type', 'date'])
export class Sacrament extends BaseEntity {
  @Column({ type: 'uuid' })
  personId: string;

  @Column({ type: 'varchar', length: 24 })
  type: SacramentType;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  place: string | null; // e.g. "Nhà thờ Bến Hải"

  @Column({ type: 'varchar', length: 150, nullable: true })
  minister: string | null; // the presiding minister

  /** Register number, so records can be reconciled against the parish's paper books. */
  @Column({ type: 'varchar', length: 50, nullable: true })
  registerNo: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  certificateUrl: string | null;

  @ManyToOne(() => Person, (p) => p.sacraments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'person_id' })
  person: Person;
}
