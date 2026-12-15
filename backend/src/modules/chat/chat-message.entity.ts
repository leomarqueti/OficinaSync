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
import { ChatConversations } from './chat-conversation.entity';

/** Mensagem do chat interno: texto, foto, ou os dois. `urgent` = "chamar atenção" (toca o alarme). */
@Entity('chat_messages')
@Index('IDX_chat_messages_conversation', ['conversation', 'message_id'])
export class ChatMessages {
  @PrimaryGeneratedColumn()
  message_id: number;

  @ManyToOne(() => ChatConversations, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation: ChatConversations;

  @Index()
  @ManyToOne(() => Tenants, { nullable: false })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenants;

  @ManyToOne(() => Users, { nullable: false })
  @JoinColumn({ name: 'sender_user_id' })
  sender: Users;

  @Column({ type: 'nvarchar', length: 2000, nullable: true })
  body: string | null;

  @Column({ type: 'bit', default: false })
  urgent: boolean;

  @Column({ type: 'varchar', length: 200, nullable: true })
  photo_object_name: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  photo_mime: string | null;

  @Column({ type: 'int', nullable: true })
  photo_size: number | null;

  @CreateDateColumn()
  created_at: Date;
}
