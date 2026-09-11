import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { Person } from './person.entity';
import { AcademicYear } from './academic-year.entity';

/** A role held outside of running a class — the "Other" section of the specification. */
@Entity('appointments')
@Index(['academicYearId'])
export class Appointment extends BaseEntity {
  @Column({ type: 'uuid' })
  personId: string;

  @Column({ type: 'uuid' })
  academicYearId: string;

  /** e.g. "Cha xứ", "Trưởng xứ đoàn", "Trưởng ban học vụ", "Trưởng khối Thiếu" */
  @Column({ type: 'varchar', length: 150 })
  title: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  @ManyToOne(() => Person, (p) => p.appointments)
  @JoinColumn({ name: 'person_id' })
  person: Person;

  @ManyToOne(() => AcademicYear)
  @JoinColumn({ name: 'academic_year_id' })
  academicYear: AcademicYear;
}
