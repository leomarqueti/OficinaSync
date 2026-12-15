import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Tenants } from '../tenants/tenants.entity';

/** Lista de termos guardada como texto, um por linha. */
const termsTransformer = {
  to: (value: string[] | null | undefined): string => (value ?? []).join('\n'),
  from: (value: string | null): string[] =>
    value ? value.split('\n').filter(Boolean) : [],
};

/**
 * Prazo de um serviço que volta (troca de óleo a cada 6 meses ou 10.000 km...).
 * Configurado pelo escritório da oficina. Um serviço da OS "conta" quando a descrição
 * dele bate com um dos `terms` (ver `matchesTerms`).
 */
@Entity('service_reminder_rules')
export class ServiceReminderRules {
  @PrimaryGeneratedColumn()
  rule_id: number;

  @Index()
  @ManyToOne(() => Tenants, { nullable: false })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenants;

  @Column({ type: 'nvarchar', length: 80 })
  name: string;

  @Column({ type: 'nvarchar', length: 1000, transformer: termsTransformer })
  terms: string[];

  @Column({ type: 'int', nullable: true })
  interval_months: number | null;

  @Column({ type: 'int', nullable: true })
  interval_km: number | null;

  /** Mensagem própria do serviço (null = mensagem padrão do sistema). */
  @Column({ type: 'nvarchar', length: 1000, nullable: true })
  message_template: string | null;

  @Column({ type: 'bit', default: true })
  is_active: boolean;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
