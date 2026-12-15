import { MigrationInterface, QueryRunner } from 'typeorm';

/** Lembretes de serviço: prazos por serviço (service_reminder_rules) e o que o escritório fez com cada lembrete (service_reminder_states). Só cria tabelas novas. */

export class ServiceReminders1797269096761 implements MigrationInterface {
  name = 'ServiceReminders1797269096761';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "service_reminder_rules" ("rule_id" int NOT NULL IDENTITY(1,1), "name" nvarchar(80) NOT NULL, "terms" nvarchar(1000) NOT NULL, "interval_months" int, "interval_km" int, "message_template" nvarchar(1000), "is_active" bit NOT NULL CONSTRAINT "DF_13023063ef9d85133aca05765b2" DEFAULT 1, "created_at" datetime2 NOT NULL CONSTRAINT "DF_deeb6b099c2b8456f91defeca65" DEFAULT getdate(), "updated_at" datetime2 NOT NULL CONSTRAINT "DF_f42252d0a3ea6fec7cf8e785651" DEFAULT getdate(), "tenant_id" int NOT NULL, CONSTRAINT "PK_e7fe722bf34402ccfea7e074e97" PRIMARY KEY ("rule_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4d7c936a8df2961f19c1867921" ON "service_reminder_rules" ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "service_reminder_states" ("state_id" int NOT NULL IDENTITY(1,1), "status" varchar(20) NOT NULL, "snoozed_until" date, "note" nvarchar(300), "updated_at" datetime2 NOT NULL CONSTRAINT "DF_f0ac50aa81bf1b6f18196e60f12" DEFAULT getdate(), "tenant_id" int NOT NULL, "rule_id" int NOT NULL, "service_order_id" int NOT NULL, "updated_by_user_id" int, CONSTRAINT "UQ_reminder_rule_order" UNIQUE ("rule_id", "service_order_id"), CONSTRAINT "check_values_reminder_status" CHECK ("status" IN ('reminded','snoozed','done')), CONSTRAINT "PK_102151778024f8049f6b95f930f" PRIMARY KEY ("state_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_da149178f43f33bcd74020d38a" ON "service_reminder_states" ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b16e629cba0a75e56ec87062af" ON "service_reminder_states" ("service_order_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "service_reminder_rules" ADD CONSTRAINT "FK_4d7c936a8df2961f19c18679210" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_reminder_states" ADD CONSTRAINT "FK_da149178f43f33bcd74020d38a2" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_reminder_states" ADD CONSTRAINT "FK_d5437bb4c59ffc6546dc7a856da" FOREIGN KEY ("rule_id") REFERENCES "service_reminder_rules"("rule_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_reminder_states" ADD CONSTRAINT "FK_b16e629cba0a75e56ec87062af1" FOREIGN KEY ("service_order_id") REFERENCES "service_orders"("service_order_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_reminder_states" ADD CONSTRAINT "FK_ac0f6284f7993152c0c70342158" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "service_reminder_states" DROP CONSTRAINT "FK_ac0f6284f7993152c0c70342158"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_reminder_states" DROP CONSTRAINT "FK_b16e629cba0a75e56ec87062af1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_reminder_states" DROP CONSTRAINT "FK_d5437bb4c59ffc6546dc7a856da"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_reminder_states" DROP CONSTRAINT "FK_da149178f43f33bcd74020d38a2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_reminder_rules" DROP CONSTRAINT "FK_4d7c936a8df2961f19c18679210"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_b16e629cba0a75e56ec87062af" ON "service_reminder_states"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_da149178f43f33bcd74020d38a" ON "service_reminder_states"`,
    );
    await queryRunner.query(`DROP TABLE "service_reminder_states"`);
    await queryRunner.query(
      `DROP INDEX "IDX_4d7c936a8df2961f19c1867921" ON "service_reminder_rules"`,
    );
    await queryRunner.query(`DROP TABLE "service_reminder_rules"`);
  }
}
