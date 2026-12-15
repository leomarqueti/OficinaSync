import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Tenants } from '../tenants/tenants.entity';
import { Cars } from '../cars/cars.entity';
import { Clients } from '../clients/clients.entity';
import { Users } from '../users/users.entity';
import { Status } from './status.enum';
import { FinalVerdict } from './finalVerdict.enum';
import { PromoVideoStatus } from './promoVideoStatus.enum';
import { Sections } from '../sections/section.entity';

@Entity('service_orders')
@Check(
  'check_values_orders_status',
  `"status" IN  ('open','in_progress','done','cancelled')`,
)
@Check(
  'check_values_orders_final_verdict',
  `"final_verdict" IN ('resolved','not_resolved','partial')`,
)
@Check(
  'check_values_orders_promo_video_status',
  `"promo_video_status" IN ('none','processing','ready','failed')`,
)
export class ServiceOrders {
  @PrimaryGeneratedColumn()
  service_order_id: number;

  @Column({
    type: 'varchar',
    default: Status.OPEN,
  })
  status: Status;

  @Column({
    type: 'varchar',
    unique: true,
  })
  public_token: string;

  @Column({
    type: 'text',
    nullable: true,
  })
  client_complaint: string | null;

  @CreateDateColumn()
  created_at: Date;

  @Column({
    type: 'datetime',
    nullable: true,
  })
  finished_at: Date | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  root_cause: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  conclusion: string | null;

  @Column({
    type: 'varchar',
    nullable: true,
  })
  final_verdict: FinalVerdict | null;

  @Column({
    type: 'varchar',
    default: PromoVideoStatus.NONE,
  })
  promo_video_status: PromoVideoStatus;

  // KM do veículo nessa visita — nullable pra não quebrar OS já existentes,
  // que caem de volta pro mileage_in do carro (só a primeira entrada histórica).
  @Column({
    type: 'integer',
    nullable: true,
  })
  mileage_in: number | null;

  // SQL Server não indexa FKs automaticamente — o dashboard filtra por tenant em toda carga.
  @Index()
  @ManyToOne(() => Tenants, (tenant) => tenant.serviceOrders, {
    nullable: false,
  })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenants;

  @ManyToOne(() => Cars, (car) => car.serviceOrders, {
    nullable: false,
  })
  @JoinColumn({ name: 'car_id' })
  car: Cars;

  /**
   * Quem trouxe o carro NESTA visita (opção A, 2026-10-19). null = cai pro dono do carro
   * (OS antigas). Sempre leia via `orderClient(order)`, nunca `order.car.client` direto.
   */
  @Index()
  @ManyToOne(() => Clients, { nullable: true })
  @JoinColumn({ name: 'client_id' })
  client: Clients | null;

  @ManyToOne(() => Users, (user) => user.serviceOrders, {
    nullable: false,
  })
  @JoinColumn({ name: 'user_id' })
  user: Users;

  /** Quem responde pela OS (equipe/comissão). null = quem abriu (`user`). */
  @ManyToOne(() => Users, { nullable: true })
  @JoinColumn({ name: 'responsible_user_id' })
  responsible: Users | null;

  /**
   * Pré-OS: o escritório anotou o carro (placa + cliente + pedido) e o mecânico ainda não
   * completou a abertura (KM e fotos de entrada). Quem digitar a mesma placa recebe a OS pronta.
   */
  @Column({ type: 'bit', default: false })
  pre_open: boolean;

  /** Quem completou a abertura que outra pessoa começou (mecânico na pré-OS, escritório no cliente). */
  @ManyToOne(() => Users, { nullable: true })
  @JoinColumn({ name: 'completed_by_user_id' })
  completedBy: Users | null;

  @Column({ type: 'datetime', nullable: true })
  completed_at: Date | null;

  /** OS cancelada pelo escritório: quando, quem e por quê. Ao reabrir, os três voltam a null. */
  @Column({ type: 'datetime', nullable: true })
  cancelled_at: Date | null;

  @Column({ type: 'nvarchar', length: 300, nullable: true })
  cancel_reason: string | null;

  @ManyToOne(() => Users, { nullable: true })
  @JoinColumn({ name: 'cancelled_by_user_id' })
  cancelledBy: Users | null;

  /** Anotações do escritório — NUNCA vão pra página pública nem pro laudo. */
  @Column({ type: 'nvarchar', length: 'max', nullable: true })
  internal_notes: string | null;

  @OneToMany(() => Sections, (section) => section.serviceOrder)
  sections: Sections[];
}
