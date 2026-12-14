import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../AuthModule/authModule.module';
import { ServiceOrderParticipants } from '../internal/service-order-participant.entity';
import { MinioModule } from '../minio/minio.module';
import { ServiceOrders } from '../serviceOrder/serviceOrder.entity';
import { UsersModule } from '../users/users.module';
import { YardBoardController } from './yard-board.controller';
import { YardBoardScreens } from './yard-board-screen.entity';
import { YardBoardService } from './yard-board.service';

/** Painel do pátio: TV com os carros em serviço, quem está mexendo e a etapa em cores. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      YardBoardScreens,
      ServiceOrders,
      ServiceOrderParticipants,
    ]),
    UsersModule,
    AuthModule,
    MinioModule,
  ],
  controllers: [YardBoardController],
  providers: [YardBoardService],
})
export class YardBoardModule {}
