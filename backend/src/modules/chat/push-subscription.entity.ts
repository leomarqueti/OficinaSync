import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Tenants } from '../tenants/tenants.entity';
import { Users } from '../users/users.entity';

/**
 * Aparelho que aceitou receber aviso com o app fechado (Web Push). Um por navegador/celular.
 * `endpoint_hash` (sha256 do endereço) é o que garante um registro por aparelho — o endereço
 * em si passa do limite de índice do SQL Server.
 */
@Entity('push_subscriptions')
export class PushSubscriptions {
  @PrimaryGeneratedColumn()
  subscription_id: number;

  @Index('UQ_push_endpoint_hash', { unique: true })
  @Column({ type: 'varchar', length: 64 })
  endpoint_hash: string;

  @Column({ type: 'nvarchar', length: 1000 })
  endpoint: string;

  @Column({ type: 'varchar', length: 200 })
  p256dh: string;

  @Column({ type: 'varchar', length: 100 })
  auth: string;

  @Index()
  @ManyToOne(() => Users, { nullable: false })
  @JoinColumn({ name: 'user_id' })
  user: Users;

  @ManyToOne(() => Tenants, { nullable: false })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenants;

  @CreateDateColumn()
  created_at: Date;
}
