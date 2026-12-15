import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Configurações do servidor que nascem sozinhas na primeira subida (ex: chaves do aviso com app fechado). */
@Entity('app_settings')
export class AppSettings {
  @PrimaryColumn({ type: 'varchar', length: 60 })
  setting_key: string;

  @Column({ type: 'nvarchar', length: 'MAX' })
  value: string;
}
