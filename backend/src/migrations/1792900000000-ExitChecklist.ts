import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Checklist de saída obrigatório no finalizar da OS (2026-12-14):
 * - service_orders.exit_checklist (mesmo tipo do simple-json: ntext);
 * - section type 'exit_check' (fotos das áreas, só da equipe). O migration:generate não vê
 *   mudança no corpo de um @Check (compara por nome), então o DROP/ADD é escrito à mão.
 */
export class ExitChecklist1792900000000 implements MigrationInterface {
    name = 'ExitChecklist1792900000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "service_orders" ADD "exit_checklist" ntext`);
        await queryRunner.query(`ALTER TABLE "sections" DROP CONSTRAINT "check_values_section_type"`);
        await queryRunner.query(`ALTER TABLE "sections" ADD CONSTRAINT "check_values_section_type" CHECK ("type" IN ('intake','checkin','obd_scan','diagnosis','repair','preventive','final','exit_check'))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM "medias" WHERE "section_id" IN (SELECT "section_id" FROM "sections" WHERE "type" = 'exit_check')`);
        await queryRunner.query(`DELETE FROM "sections" WHERE "type" = 'exit_check'`);
        await queryRunner.query(`ALTER TABLE "sections" DROP CONSTRAINT "check_values_section_type"`);
        await queryRunner.query(`ALTER TABLE "sections" ADD CONSTRAINT "check_values_section_type" CHECK ("type" IN ('intake','checkin','obd_scan','diagnosis','repair','preventive','final'))`);
        await queryRunner.query(`ALTER TABLE "service_orders" DROP COLUMN "exit_checklist"`);
    }

}
