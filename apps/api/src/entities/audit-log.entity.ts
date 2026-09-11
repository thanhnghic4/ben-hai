import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from './user.entity';

/**
 * NON-NEGOTIABLE.
 * Admins and managers may edit LOCKED attendance at any time. Without a trail
 * there will come a day when "who changed my child's attendance score?" has no
 * answer. This is not a nice-to-have.
 */
@Entity('audit_logs')
@Index(['entity', 'entityId'])
@Index(['createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;

  /** e.g. "attendance.update_locked", "config.change", "role.grant" */
  @Column({ type: 'varchar', length: 100 })
  action: string;

  @Column({ type: 'varchar', length: 60 })
  entity: string;

  @Column({ type: 'varchar', length: 60 })
  entityId: string;

  @Column({ type: 'jsonb', nullable: true })
  before: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  after: Record<string, unknown> | null;

  /** MANDATORY when editing a LOCKED sheet. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  reason: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  ipAddress: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'actor_id' })
  actor: User | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
