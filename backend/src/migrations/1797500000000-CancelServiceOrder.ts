import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Cancelar e reabrir OS (pedido do Leonardo, 2026-12-15). Só ADICIONA colunas: nenhuma OS
 * existente muda. O status "cancelled" já era aceito pela tabela, só não tinha como chegar nele.
 */
export class CancelServiceOrder1797500000000 implements MigrationInterface {
    name = 'CancelServiceOrder1797500000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "service_orders" ADD "cancelled_at" datetime NULL`);
        await queryRunner.query(`ALTER TABLE "service_orders" ADD "cancel_reason" nvarchar(300) NULL`);
        await queryRunner.query(`ALTER TABLE "service_orders" ADD "cancelled_by_user_id" int NULL`);
        await queryRunner.query(`ALTER TABLE "service_orders" ADD CONSTRAINT "FK_service_orders_cancelled_by" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "service_orders" DROP CONSTRAINT "FK_service_orders_cancelled_by"`);
        await queryRunner.query(`ALTER TABLE "service_orders" DROP COLUMN "cancelled_by_user_id"`);
        await queryRunner.query(`ALTER TABLE "service_orders" DROP COLUMN "cancel_reason"`);
        await queryRunner.query(`ALTER TABLE "service_orders" DROP COLUMN "cancelled_at"`);
    }
}
