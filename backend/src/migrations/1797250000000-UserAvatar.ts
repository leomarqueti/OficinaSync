import { MigrationInterface, QueryRunner } from "typeorm";

/** Foto do funcionário: rosto redondo de quem está trabalhando em cada OS. Só colunas novas e opcionais. */
export class UserAvatar1797250000000 implements MigrationInterface {
    name = 'UserAvatar1797250000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD "avatar_object_name" varchar(255) NULL`);
        await queryRunner.query(`ALTER TABLE "users" ADD "avatar_size" int NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "avatar_size"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "avatar_object_name"`);
    }
}
