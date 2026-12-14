import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../AuthModule/authModule.module';
import { InternalModule } from '../internal/internal.module';
import { ServiceOrderServices } from '../internal/service-order-service.entity';
import { MediaModule } from '../medias/media.module';
import { MinioModule } from '../minio/minio.module';
import { ServiceOrders } from '../serviceOrder/serviceOrder.entity';
import { ServiceOrderRecommendations } from './recommendation.entity';
import {
  PublicCareController,
  RecommendationsController,
} from './recommendations.controller';
import { RecommendationsService } from './recommendations.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ServiceOrderRecommendations,
      ServiceOrders,
      ServiceOrderServices,
    ]),
    AuthModule,
    InternalModule,
    MinioModule,
    MediaModule,
  ],
  controllers: [RecommendationsController, PublicCareController],
  providers: [RecommendationsService],
})
export class RecommendationsModule {}
