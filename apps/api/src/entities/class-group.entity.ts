import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, Unique } from 'typeorm';
import { BaseEntity } from './base.entity';
import { AcademicYear } from './academic-year.entity';
import { Division } from './division.entity';
import { Enrollment } from './enrollment.entity';
import { AttendanceSheet } from './attendance-sheet.entity';

/**
 * A class — belonging to exactly ONE academic year.
 * "Thieu Nhi 1" in 2025-2026 and in 2026-2027 are TWO different records,
 * because their students and catechists are different people.
 */
@Entity('class_groups')
@Unique(['academicYearId', 'name'])
@Index(['academicYearId'])
export class ClassGroup extends BaseEntity {
  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'uuid' })
  divisionId: string;

  @Column({ type: 'varchar', length: 100 })
  name: string; // e.g. "Thiếu Nhi 1"

  @Column({ type: 'int', default: 0 })
  displayOrder: number;

  @ManyToOne(() => AcademicYear, (a) => a.classGroups)
  @JoinColumn({ name: 'academic_year_id' })
  academicYear: AcademicYear;

  @ManyToOne(() => Division, (d) => d.classGroups)
  @JoinColumn({ name: 'division_id' })
  division: Division;

  @OneToMany(() => Enrollment, (e) => e.classGroup)
  enrollments: Enrollment[];

  @OneToMany(() => AttendanceSheet, (s) => s.classGroup)
  attendanceSheets: AttendanceSheet[];
}
