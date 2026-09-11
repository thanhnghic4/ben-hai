import { Column, Entity, OneToMany } from 'typeorm';
import { BaseEntity } from './base.entity';
import { ClassGroup } from './class-group.entity';

/**
 * An age division: Chien Con, Au Nhi, Thieu Nhi, Nghia Si, Hiep Si.
 * A table rather than an enum, because admins need to add and rename these
 * themselves.
 */
@Entity('divisions')
export class Division extends BaseEntity {
  @Column({ type: 'varchar', length: 50, unique: true })
  name: string;

  @Column({ type: 'int', default: 0 })
  displayOrder: number;

  @OneToMany(() => ClassGroup, (c) => c.division)
  classGroups: ClassGroup[];
}
