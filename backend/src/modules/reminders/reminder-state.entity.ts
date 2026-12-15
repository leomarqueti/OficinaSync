import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { ServiceOrders } from '../serviceOrder/serviceOrder.entity';
import { Tenants } from '../tenants/tenants.entity';
import { Users } from '../users/users.entity';
import { ServiceReminderRules } from './reminder-rule.entity';

export enum ReminderStatus {
  /** O escritório já mandou a mensagem. */
  REMINDED = 'reminded',
  /** Lembrar de novo a partir de `snoozed_until`. */
  SNOOZED = 'snoozed',
  /** Não precisa lembrar (fez em outro lugar, vendeu o carro...). */
  DONE = 'done',
}

/**
 * O que o escritório fez com um lembrete. Um lembrete = um prazo (`rule`) + a OS em que o
 * serviço foi feito pela última vez (`serviceOrder`). Quando o carro volta e faz o serviço de
 * novo, nasce outro lembrete (outra OS), então esta marcação não atrapalha o próximo ciclo.
 * Sem linha aqui = lembrete em aberto.
 */
@Entity('service_reminder_states')
@Unique('UQ_reminder_rule_order', ['rule', 'serviceOrder'])
@Check(
  'check_values_reminder_status',
  `"status" IN ('reminded','snoozed','done')`,
)
export class ServiceReminderStates {
  @PrimaryGeneratedColumn()
  state_id: number;

  @Index()
  @ManyToOne(() => Tenants, { nullable: false })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenants;

  @ManyToOne(() => ServiceReminderRules, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'rule_id' })
  rule: ServiceReminderRules;

  @Index()
  @ManyToOne(() => ServiceOrders, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'service_order_id' })
  serviceOrder: ServiceOrders;

  @Column({ type: 'varchar', length: 20 })
  status: ReminderStatus;

  @Column({ type: 'date', nullable: true })
  snoozed_until: string | null;

  @Column({ type: 'nvarchar', length: 300, nullable: true })
  note: string | null;

  @ManyToOne(() => Users, { nullable: true })
  @JoinColumn({ name: 'updated_by_user_id' })
  updatedBy: Users | null;

  @UpdateDateColumn()
  updated_at: Date;
}
