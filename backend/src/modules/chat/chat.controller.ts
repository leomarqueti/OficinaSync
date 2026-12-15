import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { JwtAuthGuard } from '../AuthModule/jwt-auth.guard';
import { UploadConcurrencyInterceptor } from '../medias/upload-concurrency.interceptor';
import { ChatEventsService } from './chat-events.service';
import { ChatService } from './chat.service';
import {
  MarkReadDto,
  PushSubscribeDto,
  PushUnsubscribeDto,
  SendMessageDto,
} from './dto/chat.dto';
import { PushService } from './push.service';

type AuthedRequest = { user: { sub: number; exp?: number } };

const PHOTO_LIMIT_BYTES = 15 * 1024 * 1024;

/** Chat interno da oficina (tipo WhatsApp só da equipe). Todas as rotas exigem login. */
// A oficina toda sai pelo mesmo IP (mesmo Wi-Fi). Conversa rápida em grupo gera muitas
// confirmações de leitura de uma vez, então as rotas do dia a dia têm um limite maior.
const CHAT_BURST = { default: { limit: 300, ttl: 60000 } };

@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly events: ChatEventsService,
    private readonly push: PushService,
  ) {}

  @Get('conversations')
  list(@Req() req: AuthedRequest) {
    return this.chat.list(req.user.sub);
  }

  @Throttle(CHAT_BURST)
  @Get('unread')
  unread(@Req() req: AuthedRequest) {
    return this.chat.unread(req.user.sub);
  }

  @Post('direct/:userId')
  openDirect(
    @Param('userId', ParseIntPipe) otherId: number,
    @Req() req: AuthedRequest,
  ) {
    return this.chat.openDirect(req.user.sub, otherId);
  }

  @Get('conversations/:id')
  header(@Param('id', ParseIntPipe) id: number, @Req() req: AuthedRequest) {
    return this.chat.header(id, req.user.sub);
  }

  @Throttle(CHAT_BURST)
  @Get('conversations/:id/messages')
  history(
    @Param('id', ParseIntPipe) id: number,
    @Query('before') before: string | undefined,
    @Query('limit') limit: string | undefined,
    @Req() req: AuthedRequest,
  ) {
    return this.chat.history(id, req.user.sub, before, limit);
  }

  @Throttle(CHAT_BURST)
  @Post('conversations/:id/messages')
  @UseInterceptors(
    UploadConcurrencyInterceptor,
    FileInterceptor('photo', { limits: { fileSize: PHOTO_LIMIT_BYTES } }),
  )
  send(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SendMessageDto,
    @UploadedFile() photo: Express.Multer.File | undefined,
    @Req() req: AuthedRequest,
  ) {
    return this.chat.send(id, req.user.sub, dto, photo);
  }

  @Throttle(CHAT_BURST)
  @Post('conversations/:id/read')
  @HttpCode(200)
  read(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: MarkReadDto,
    @Req() req: AuthedRequest,
  ) {
    return this.chat.markRead(id, req.user.sub, dto.message_id);
  }

  /** Entrega ao vivo (Server-Sent Events). O app abre uma conexão e fica ouvindo. */
  @Get('stream')
  async stream(@Req() req: AuthedRequest, @Res() res: Response) {
    const me = await this.chat.me(req.user.sub);
    const exp = req.user.exp ?? null;
    this.events.attach(me.user_id, me.tenant.id, exp, res);
  }

  @Get('push/key')
  async pushKey() {
    const keys = await this.push.getKeys();
    return { public_key: keys.publicKey };
  }

  @Post('push/subscribe')
  @HttpCode(200)
  async subscribe(@Body() dto: PushSubscribeDto, @Req() req: AuthedRequest) {
    const me = await this.chat.me(req.user.sub);
    return this.push.subscribe(me, me.tenant, {
      endpoint: dto.endpoint,
      p256dh: dto.keys.p256dh,
      auth: dto.keys.auth,
    });
  }

  @Post('push/unsubscribe')
  @HttpCode(200)
  unsubscribe(@Body() dto: PushUnsubscribeDto, @Req() req: AuthedRequest) {
    return this.push.unsubscribe(req.user.sub, dto.endpoint);
  }
}
