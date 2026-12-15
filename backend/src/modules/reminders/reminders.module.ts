import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../AuthModule/authModule.module';
import { ServiceOrderParts } from '../internal/service-order-part.entity';
import { ServiceOrderServices } from '../internal/service-order-service.entity';
import { ServiceOrders } from '../serviceOrder/serviceOrder.entity';
import { UsersModule } from '../users/users.module';
import { ServiceReminderRules } from './reminder-rule.entity';
import { ServiceReminderStates } from './reminder-state.entity';
import { RemindersController } from './reminders.controller';
import { RemindersService } from './reminders.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ServiceReminderRules,
      ServiceReminderStates,
      ServiceOrders,
      ServiceOrderServices,
      ServiceOrderParts,
    ]),
    UsersModule,
    AuthModule,
  ],
  controllers: [RemindersController],
  providers: [RemindersService],
})
export class RemindersModule {}
