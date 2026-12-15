import { MigrationInterface, QueryRunner } from 'typeorm';

/** Chat interno (conversas, mensagens, leitura), aparelhos com aviso de app fechado (push) e app_settings. Só cria tabelas novas. */

export class InternalChat1797500000000 implements MigrationInterface {
  name = 'InternalChat1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "push_subscriptions" ("subscription_id" int NOT NULL IDENTITY(1,1), "endpoint_hash" varchar(64) NOT NULL, "endpoint" nvarchar(1000) NOT NULL, "p256dh" varchar(200) NOT NULL, "auth" varchar(100) NOT NULL, "created_at" datetime2 NOT NULL CONSTRAINT "DF_0db0a88cae1f8e4831315c9e12b" DEFAULT getdate(), "user_id" int NOT NULL, "tenant_id" int NOT NULL, CONSTRAINT "PK_014c94d99067d529424eb499d7b" PRIMARY KEY ("subscription_id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_push_endpoint_hash" ON "push_subscriptions" ("endpoint_hash") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_6771f119f1c06d2ccf38f23866" ON "push_subscriptions" ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "chat_conversations" ("conversation_id" int NOT NULL IDENTITY(1,1), "kind" varchar(10) NOT NULL, "member_key" varchar(40) NOT NULL, "last_message_at" datetime2, "created_at" datetime2 NOT NULL CONSTRAINT "DF_69621e650d3ff3221fc59d3f3e8" DEFAULT getdate(), "tenant_id" int NOT NULL, "user_a_id" int, "user_b_id" int, CONSTRAINT "UQ_chat_conversation_key" UNIQUE ("tenant_id", "member_key"), CONSTRAINT "check_values_chat_kind" CHECK ("kind" IN ('group','direct')), CONSTRAINT "PK_cc46897584a6ee394bf0dffbed7" PRIMARY KEY ("conversation_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_7ef2018a366e10359ae85e95c9" ON "chat_conversations" ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "chat_reads" ("read_id" int NOT NULL IDENTITY(1,1), "last_read_message_id" int NOT NULL CONSTRAINT "DF_f80d4cf5abf27814eaf73070076" DEFAULT 0, "updated_at" datetime2 NOT NULL CONSTRAINT "DF_3883f13cf3b6e4bf1e27472ace7" DEFAULT getdate(), "conversation_id" int NOT NULL, "user_id" int NOT NULL, CONSTRAINT "UQ_chat_read_conversation_user" UNIQUE ("conversation_id", "user_id"), CONSTRAINT "PK_7106e3fb1040926e6a99c155b47" PRIMARY KEY ("read_id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "chat_messages" ("message_id" int NOT NULL IDENTITY(1,1), "body" nvarchar(2000), "urgent" bit NOT NULL CONSTRAINT "DF_766cebbc8e931d90a308b55aad5" DEFAULT 0, "photo_object_name" varchar(200), "photo_mime" varchar(50), "photo_size" int, "created_at" datetime2 NOT NULL CONSTRAINT "DF_52d89390506ed998a56a73c04cd" DEFAULT getdate(), "conversation_id" int NOT NULL, "tenant_id" int NOT NULL, "sender_user_id" int NOT NULL, CONSTRAINT "PK_300f1fa55a5fffb36c7763b2de8" PRIMARY KEY ("message_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_2e818d30c3c802e361e8bc6206" ON "chat_messages" ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_chat_messages_conversation" ON "chat_messages" ("conversation_id", "message_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "app_settings" ("setting_key" varchar(60) NOT NULL, "value" nvarchar(MAX) NOT NULL, CONSTRAINT "PK_fbd4883e4a11fe3b88302db7da6" PRIMARY KEY ("setting_key"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "push_subscriptions" ADD CONSTRAINT "FK_6771f119f1c06d2ccf38f238664" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "push_subscriptions" ADD CONSTRAINT "FK_0d2adb8c2d4ac8acf39adbd0e5a" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_conversations" ADD CONSTRAINT "FK_7ef2018a366e10359ae85e95c9b" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_conversations" ADD CONSTRAINT "FK_3779ef16378ca39a5b3e31985ef" FOREIGN KEY ("user_a_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_conversations" ADD CONSTRAINT "FK_e81579d5f4c8c51ecf3475b1ef0" FOREIGN KEY ("user_b_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_reads" ADD CONSTRAINT "FK_08b16e42219a64ea4580021acc3" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("conversation_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_reads" ADD CONSTRAINT "FK_e371b4cda152da0d3eafac5b1f1" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_messages" ADD CONSTRAINT "FK_3d623662d4ee1219b23cf61e649" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("conversation_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_messages" ADD CONSTRAINT "FK_2e818d30c3c802e361e8bc62060" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_messages" ADD CONSTRAINT "FK_73245e057f063d01b5510f6d46f" FOREIGN KEY ("sender_user_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chat_messages" DROP CONSTRAINT "FK_73245e057f063d01b5510f6d46f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_messages" DROP CONSTRAINT "FK_2e818d30c3c802e361e8bc62060"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_messages" DROP CONSTRAINT "FK_3d623662d4ee1219b23cf61e649"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_reads" DROP CONSTRAINT "FK_e371b4cda152da0d3eafac5b1f1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_reads" DROP CONSTRAINT "FK_08b16e42219a64ea4580021acc3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_conversations" DROP CONSTRAINT "FK_e81579d5f4c8c51ecf3475b1ef0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_conversations" DROP CONSTRAINT "FK_3779ef16378ca39a5b3e31985ef"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chat_conversations" DROP CONSTRAINT "FK_7ef2018a366e10359ae85e95c9b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "push_subscriptions" DROP CONSTRAINT "FK_0d2adb8c2d4ac8acf39adbd0e5a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "push_subscriptions" DROP CONSTRAINT "FK_6771f119f1c06d2ccf38f238664"`,
    );
    await queryRunner.query(`DROP TABLE "app_settings"`);
    await queryRunner.query(
      `DROP INDEX "IDX_chat_messages_conversation" ON "chat_messages"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_2e818d30c3c802e361e8bc6206" ON "chat_messages"`,
    );
    await queryRunner.query(`DROP TABLE "chat_messages"`);
    await queryRunner.query(`DROP TABLE "chat_reads"`);
    await queryRunner.query(
      `DROP INDEX "IDX_7ef2018a366e10359ae85e95c9" ON "chat_conversations"`,
    );
    await queryRunner.query(`DROP TABLE "chat_conversations"`);
    await queryRunner.query(
      `DROP INDEX "IDX_6771f119f1c06d2ccf38f23866" ON "push_subscriptions"`,
    );
    await queryRunner.query(
      `DROP INDEX "UQ_push_endpoint_hash" ON "push_subscriptions"`,
    );
    await queryRunner.query(`DROP TABLE "push_subscriptions"`);
  }
}
