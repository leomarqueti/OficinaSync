import { MigrationInterface, QueryRunner } from 'typeorm';

/** Recomendações extras da OS ("relatório de cuidado do veículo"): só adiciona a tabela. */
export class ServiceOrderRecommendations1792900000000 implements MigrationInterface {
  name = 'ServiceOrderRecommendations1792900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "service_order_recommendations" ("recommendation_id" int NOT NULL IDENTITY(1,1), "title" nvarchar(150) NOT NULL, "mechanic_note" nvarchar(1000), "client_text" nvarchar(1000), "urgency" varchar(20) NOT NULL, "status" varchar(20) NOT NULL CONSTRAINT "DF_recommendation_status" DEFAULT 'draft', "price" decimal(10,2), "photo_object_name" varchar(255), "photo_mime" varchar(100), "photo_size" int, "offered_at" datetime2, "responded_at" datetime2, "response_channel" varchar(20), "service_id" int, "source_recommendation_id" int, "created_at" datetime2 NOT NULL CONSTRAINT "DF_recommendation_created_at" DEFAULT getdate(), "updated_at" datetime2 NOT NULL CONSTRAINT "DF_recommendation_updated_at" DEFAULT getdate(), "service_order_id" int NOT NULL, "tenant_id" int NOT NULL, "car_id" int NOT NULL, "created_by_user_id" int, "offered_by_user_id" int, "responded_by_user_id" int, CONSTRAINT "check_recommendation_urgency" CHECK ("urgency" IN ('now','soon','can_wait')), CONSTRAINT "check_recommendation_status" CHECK ("status" IN ('draft','offered','approved','declined','withdrawn')), CONSTRAINT "PK_service_order_recommendations" PRIMARY KEY ("recommendation_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_recommendation_order" ON "service_order_recommendations" ("service_order_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_recommendation_tenant" ON "service_order_recommendations" ("tenant_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_recommendation_car" ON "service_order_recommendations" ("car_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" ADD CONSTRAINT "FK_recommendation_order" FOREIGN KEY ("service_order_id") REFERENCES "service_orders"("service_order_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" ADD CONSTRAINT "FK_recommendation_tenant" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" ADD CONSTRAINT "FK_recommendation_car" FOREIGN KEY ("car_id") REFERENCES "cars"("car_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" ADD CONSTRAINT "FK_recommendation_created_by" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" ADD CONSTRAINT "FK_recommendation_offered_by" FOREIGN KEY ("offered_by_user_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" ADD CONSTRAINT "FK_recommendation_responded_by" FOREIGN KEY ("responded_by_user_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" DROP CONSTRAINT "FK_recommendation_responded_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" DROP CONSTRAINT "FK_recommendation_offered_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" DROP CONSTRAINT "FK_recommendation_created_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" DROP CONSTRAINT "FK_recommendation_car"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" DROP CONSTRAINT "FK_recommendation_tenant"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_order_recommendations" DROP CONSTRAINT "FK_recommendation_order"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_recommendation_car" ON "service_order_recommendations"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_recommendation_tenant" ON "service_order_recommendations"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_recommendation_order" ON "service_order_recommendations"`,
    );
    await queryRunner.query(`DROP TABLE "service_order_recommendations"`);
  }
}
