import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Tenants } from '../tenants/tenants.entity';
import { Users } from '../users/users.entity';

export enum ConversationKind {
  /** "Oficina toda": todo mundo ativo da oficina. Uma por oficina. */
  GROUP = 'group',
  /** Particular entre duas pessoas da mesma oficina. */
  DIRECT = 'direct',
}

/**
 * Conversa do chat interno. `member_key` deixa achar (e não duplicar) a conversa:
 * 'group' para a da oficina toda, 'dm:<menor id>:<maior id>' para a particular.
 */
@Entity('chat_conversations')
@Unique('UQ_chat_conversation_key', ['tenant', 'member_key'])
@Check('check_values_chat_kind', `"kind" IN ('group','direct')`)
export class ChatConversations {
  @PrimaryGeneratedColumn()
  conversation_id: number;

  @Index()
  @ManyToOne(() => Tenants, { nullable: false })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenants;

  @Column({ type: 'varchar', length: 10 })
  kind: ConversationKind;

  @Column({ type: 'varchar', length: 40 })
  member_key: string;

  /** Só nas particulares: as duas pessoas (a de menor id em `userA`). */
  @ManyToOne(() => Users, { nullable: true })
  @JoinColumn({ name: 'user_a_id' })
  userA: Users | null;

  @ManyToOne(() => Users, { nullable: true })
  @JoinColumn({ name: 'user_b_id' })
  userB: Users | null;

  @Column({ type: 'datetime2', nullable: true })
  last_message_at: Date | null;

  @CreateDateColumn()
  created_at: Date;
}
