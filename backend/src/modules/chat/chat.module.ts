import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../AuthModule/authModule.module';
import { MediaModule } from '../medias/media.module';
import { MinioModule } from '../minio/minio.module';
import { UsersModule } from '../users/users.module';
import { AppSettings } from './app-setting.entity';
import { ChatConversations } from './chat-conversation.entity';
import { ChatEventsService } from './chat-events.service';
import { ChatMessages } from './chat-message.entity';
import { ChatReads } from './chat-read.entity';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { PushSubscriptions } from './push-subscription.entity';
import { PushService } from './push.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ChatConversations,
      ChatMessages,
      ChatReads,
      PushSubscriptions,
      AppSettings,
    ]),
    UsersModule,
    AuthModule,
    MinioModule,
    MediaModule,
  ],
  controllers: [ChatController],
  providers: [ChatService, ChatEventsService, PushService],
  exports: [ChatEventsService],
})
export class ChatModule {}
