import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Cars } from '../cars/cars.entity';
import { decimalTransformer } from '../internal/decimal.transformer';
import { ServiceOrders } from '../serviceOrder/serviceOrder.entity';
import { Tenants } from '../tenants/tenants.entity';
import { Users } from '../users/users.entity';
import type { RecommendationStatus, Urgency } from './recommendation-rules';

/**
 * Serviço extra que o mecânico conferiu no carro e a oficina oferece ao cliente
 * (ex.: entrou para ver o sensor de nível, mas tem lâmpada queimada).
 * `mechanic_note` é interno; o cliente lê só `client_text`, escrito pelo escritório.
 */
@Entity('service_order_recommendations')
@Check('check_recommendation_urgency', `"urgency" IN ('now','soon','can_wait')`)
@Check(
  'check_recommendation_status',
  `"status" IN ('draft','offered','approved','declined','withdrawn')`,
)
export class ServiceOrderRecommendations {
  @PrimaryGeneratedColumn()
  recommendation_id: number;

  @Index()
  @ManyToOne(() => ServiceOrders, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'service_order_id' })
  serviceOrder: ServiceOrders;

  @Index()
  @ManyToOne(() => Tenants, { nullable: false })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenants;

  /** Guardado direto para achar o que ficou pra depois nas próximas visitas do mesmo carro. */
  @Index()
  @ManyToOne(() => Cars, { nullable: false })
  @JoinColumn({ name: 'car_id' })
  car: Cars;

  @Column({ type: 'nvarchar', length: 150 })
  title: string;

  @Column({ type: 'nvarchar', length: 1000, nullable: true })
  mechanic_note: string | null;

  @Column({ type: 'nvarchar', length: 1000, nullable: true })
  client_text: string | null;

  @Column({ type: 'varchar', length: 20 })
  urgency: Urgency;

  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status: RecommendationStatus;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  price: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  photo_object_name: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  photo_mime: string | null;

  @Column({ type: 'int', nullable: true })
  photo_size: number | null;

  @ManyToOne(() => Users, { nullable: true })
  @JoinColumn({ name: 'created_by_user_id' })
  createdBy: Users | null;

  @ManyToOne(() => Users, { nullable: true })
  @JoinColumn({ name: 'offered_by_user_id' })
  offeredBy: Users | null;

  @Column({ type: 'datetime2', nullable: true })
  offered_at: Date | null;

  @Column({ type: 'datetime2', nullable: true })
  responded_at: Date | null;

  /** 'client_page' (o cliente tocou na página) ou 'office' (respondeu por telefone e o escritório marcou). */
  @Column({ type: 'varchar', length: 20, nullable: true })
  response_channel: 'client_page' | 'office' | null;

  @ManyToOne(() => Users, { nullable: true })
  @JoinColumn({ name: 'responded_by_user_id' })
  respondedBy: Users | null;

  /** Linha de serviço criada na ficha quando o cliente aprova (sem FK: some junto com a OS). */
  @Column({ type: 'int', nullable: true })
  service_id: number | null;

  /** Item de uma visita anterior que foi oferecido de novo (sem FK, só rastreio). */
  @Column({ type: 'int', nullable: true })
  source_recommendation_id: number | null;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
