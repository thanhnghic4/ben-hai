import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import type { NoteType } from '@benhai/shared';
import { BaseEntity } from './base.entity';
import { Person } from './person.entity';
import { AcademicYear } from './academic-year.entity';
import { User } from './user.entity';

/**
 * A note or evaluation — written about BOTH students and catechists.
 * This is the second reason (alongside Sacrament) that the persons table is
 * unified: splitting into students/catechists would force this table onto a
 * polymorphic key, and Postgres cannot enforce referential integrity on one.
 */
@Entity('notes')
@Index(['targetPersonId', 'academicYearId'])
export class Note extends BaseEntity {
  @Column({ type: 'uuid' })
  targetPersonId: string;

  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'uuid' })
  authorId: string;

  @Column({ type: 'varchar', length: 24 })
  type: NoteType;

  @Column({ type: 'text' })
  content: string;

  /**
   * true means only ADMIN/MANAGER can read it.
   * Evaluations of catechists are usually sensitive; who may read them needs
   * to be settled explicitly before this feature is opened up more widely.
   */
  @Column({ type: 'boolean', default: false })
  isConfidential: boolean;

  @ManyToOne(() => Person, (p) => p.notesReceived)
  @JoinColumn({ name: 'target_person_id' })
  targetPerson: Person;

  @ManyToOne(() => AcademicYear)
  @JoinColumn({ name: 'academic_year_id' })
  academicYear: AcademicYear;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'author_id' })
  author: User;
}
