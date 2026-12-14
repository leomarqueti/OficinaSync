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
 * Uma TV (ou monitor) que mostra o painel do pátio. Só leitura, sem login de ninguém.
 *
 * Como liga: a TV abre /patio, ganha um token secreto (fica só nela) e mostra um código
 * curto; o escritório digita o código no sistema e a TV passa a ser daquela oficina.
 * Até lá `tenant` é null e a TV não vê nada. No banco ficam só hashes (do token e do
 * código). O escritório desliga quando quiser (`revoked_at`).
 */
@Entity('yard_board_screens')
export class YardBoardScreens {
  @PrimaryGeneratedColumn()
  screen_id: number;

  @Column({ type: 'nvarchar', length: 60 })
  name: string;

  /** sha256 do token da TV (hex). O token em si nunca é guardado. */
  @Index('UQ_yard_board_screens_token_hash', { unique: true })
  @Column({ type: 'varchar', length: 64 })
  token_hash: string;

  /** sha256 do código mostrado na TV enquanto espera ser ligada; null depois de ligada. */
  @Index()
  @Column({ type: 'varchar', length: 64, nullable: true })
  pair_code_hash: string | null;

  @Column({ type: 'datetime2', nullable: true })
  pair_expires_at: Date | null;

  /** null = TV ainda esperando o escritório digitar o código. */
  @Index()
  @ManyToOne(() => Tenants, { nullable: true })
  @JoinColumn({ name: 'tenant_id' })
  tenant: Tenants | null;

  /** Quem ligou a TV. */
  @ManyToOne(() => Users, { nullable: true })
  @JoinColumn({ name: 'created_by' })
  createdBy: Users | null;

  @CreateDateColumn()
  created_at: Date;

  @Column({ type: 'datetime2', nullable: true })
  paired_at: Date | null;

  @Column({ type: 'datetime2', nullable: true })
  last_seen_at: Date | null;

  @Column({ type: 'datetime2', nullable: true })
  revoked_at: Date | null;
}
