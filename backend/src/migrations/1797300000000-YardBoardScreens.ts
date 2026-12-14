import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Painel do pátio: TVs que mostram os carros em serviço (só leitura). Tabela nova, não mexe
 * em nada existente. Nomes de constraint no padrão do TypeORM (mesmo hash que o
 * migration:generate daria), pra não aparecer diferença depois.
 */
export class YardBoardScreens1797300000000 implements MigrationInterface {
  name = 'YardBoardScreens1797300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "yard_board_screens" ("screen_id" int NOT NULL IDENTITY(1,1), "name" nvarchar(60) NOT NULL, "token_hash" varchar(64) NOT NULL, "pair_code_hash" varchar(64), "pair_expires_at" datetime2, "created_at" datetime2 NOT NULL CONSTRAINT "DF_fd60d850acfdfaf874a87744843" DEFAULT getdate(), "paired_at" datetime2, "last_seen_at" datetime2, "revoked_at" datetime2, "tenant_id" int, "created_by" int, CONSTRAINT "PK_224c1b8851bfcb7a0c0b7b387ae" PRIMARY KEY ("screen_id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_yard_board_screens_token_hash" ON "yard_board_screens" ("token_hash") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a95655b58e50dab789e4e255fb" ON "yard_board_screens" ("pair_code_hash") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a4bda42faa72e80e244eb0a3cd" ON "yard_board_screens" ("tenant_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "yard_board_screens" ADD CONSTRAINT "FK_a4bda42faa72e80e244eb0a3cde" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "yard_board_screens" ADD CONSTRAINT "FK_e55cb9cb81a4118df9020899e30" FOREIGN KEY ("created_by") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "yard_board_screens" DROP CONSTRAINT "FK_e55cb9cb81a4118df9020899e30"`,
    );
    await queryRunner.query(
      `ALTER TABLE "yard_board_screens" DROP CONSTRAINT "FK_a4bda42faa72e80e244eb0a3cde"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_a4bda42faa72e80e244eb0a3cd" ON "yard_board_screens"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_a95655b58e50dab789e4e255fb" ON "yard_board_screens"`,
    );
    await queryRunner.query(
      `DROP INDEX "UQ_yard_board_screens_token_hash" ON "yard_board_screens"`,
    );
    await queryRunner.query(`DROP TABLE "yard_board_screens"`);
  }
}
