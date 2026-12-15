import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Users } from '../users/users.entity';
import { ChatConversations } from './chat-conversation.entity';

/** Até qual mensagem cada pessoa já leu em cada conversa (sem linha = não leu nada). */
@Entity('chat_reads')
@Unique('UQ_chat_read_conversation_user', ['conversation', 'user'])
export class ChatReads {
  @PrimaryGeneratedColumn()
  read_id: number;

  @ManyToOne(() => ChatConversations, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation: ChatConversations;

  @ManyToOne(() => Users, { nullable: false })
  @JoinColumn({ name: 'user_id' })
  user: Users;

  @Column({ type: 'int', default: 0 })
  last_read_message_id: number;

  @UpdateDateColumn()
  updated_at: Date;
}
