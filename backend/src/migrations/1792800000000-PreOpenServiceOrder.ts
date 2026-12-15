import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Pré-OS (pedido do Leonardo, 2026-12-14): o escritório anota placa + cliente + pedido e o mecânico
 * completa a abertura pela placa (e o inverso). Só ADICIONA colunas: toda OS existente fica
 * pre_open = 0 e sem "quem completou" — nada muda no que já foi feito.
 */
export class PreOpenServiceOrder1792800000000 implements MigrationInterface {
    name = 'PreOpenServiceOrder1792800000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "service_orders" ADD "pre_open" bit NOT NULL CONSTRAINT "DF_service_orders_pre_open" DEFAULT 0`);
        await queryRunner.query(`ALTER TABLE "service_orders" ADD "completed_by_user_id" int NULL`);
        await queryRunner.query(`ALTER TABLE "service_orders" ADD "completed_at" datetime NULL`);
        await queryRunner.query(`ALTER TABLE "service_orders" ADD CONSTRAINT "FK_service_orders_completed_by" FOREIGN KEY ("completed_by_user_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "service_orders" DROP CONSTRAINT "FK_service_orders_completed_by"`);
        await queryRunner.query(`ALTER TABLE "service_orders" DROP COLUMN "completed_at"`);
        await queryRunner.query(`ALTER TABLE "service_orders" DROP COLUMN "completed_by_user_id"`);
        await queryRunner.query(`ALTER TABLE "service_orders" DROP CONSTRAINT "DF_service_orders_pre_open"`);
        await queryRunner.query(`ALTER TABLE "service_orders" DROP COLUMN "pre_open"`);
    }
}
