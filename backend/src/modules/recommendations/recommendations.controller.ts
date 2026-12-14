import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../AuthModule/jwt-auth.guard';
import { InternalContextService } from '../internal/internal-context.service';
import { UploadConcurrencyInterceptor } from '../medias/upload-concurrency.interceptor';
import { HARD_UPLOAD_LIMIT_BYTES } from '../minio/upload-limits';
import {
  AnswerRecommendationDto,
  CreateRecommendationDto,
  UpdateRecommendationDto,
} from './dto/recommendation.dto';
import { RecommendationsService } from './recommendations.service';

/** Equipe da oficina: mecânico anota, escritório põe preço e libera. */
@Controller('service_orders/:id/recommendations')
@UseGuards(JwtAuthGuard)
export class RecommendationsController {
  constructor(
    private readonly context: InternalContextService,
    private readonly service: RecommendationsService,
  ) {}

  @Get()
  async list(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.service.list(await this.context.load(id, req.user.sub));
  }

  @Post()
  async create(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateRecommendationDto,
    @Req() req: any,
  ) {
    return this.service.create(await this.context.load(id, req.user.sub), dto);
  }

  @Post('reoffer/:previousId')
  async reoffer(
    @Param('id', ParseIntPipe) id: number,
    @Param('previousId', ParseIntPipe) previousId: number,
    @Req() req: any,
  ) {
    return this.service.reoffer(
      await this.context.load(id, req.user.sub),
      previousId,
    );
  }

  @Patch(':recId')
  @HttpCode(HttpStatus.OK)
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Param('recId', ParseIntPipe) recId: number,
    @Body() dto: UpdateRecommendationDto,
    @Req() req: any,
  ) {
    return this.service.update(
      await this.context.load(id, req.user.sub),
      recId,
      dto,
    );
  }

  @Delete(':recId')
  @HttpCode(HttpStatus.OK)
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @Param('recId', ParseIntPipe) recId: number,
    @Req() req: any,
  ) {
    return this.service.remove(
      await this.context.load(id, req.user.sub),
      recId,
    );
  }

  @Post(':recId/photo')
  @UseInterceptors(
    UploadConcurrencyInterceptor,
    FileInterceptor('file', { limits: { fileSize: HARD_UPLOAD_LIMIT_BYTES } }),
  )
  async uploadPhoto(
    @Param('id', ParseIntPipe) id: number,
    @Param('recId', ParseIntPipe) recId: number,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
  ) {
    return this.service.uploadPhoto(
      await this.context.load(id, req.user.sub),
      recId,
      file,
    );
  }

  @Post(':recId/offer')
  @HttpCode(HttpStatus.OK)
  async offer(
    @Param('id', ParseIntPipe) id: number,
    @Param('recId', ParseIntPipe) recId: number,
    @Req() req: any,
  ) {
    return this.service.offer(await this.context.load(id, req.user.sub), recId);
  }

  @Post(':recId/withdraw')
  @HttpCode(HttpStatus.OK)
  async withdraw(
    @Param('id', ParseIntPipe) id: number,
    @Param('recId', ParseIntPipe) recId: number,
    @Req() req: any,
  ) {
    return this.service.withdraw(
      await this.context.load(id, req.user.sub),
      recId,
    );
  }

  @Post(':recId/answer')
  @HttpCode(HttpStatus.OK)
  async answer(
    @Param('id', ParseIntPipe) id: number,
    @Param('recId', ParseIntPipe) recId: number,
    @Body() dto: AnswerRecommendationDto,
    @Req() req: any,
  ) {
    return this.service.answerByOffice(
      await this.context.load(id, req.user.sub),
      recId,
      dto.decision,
    );
  }
}

/** Página do cliente (sem login, só com o link da OS): vê os itens liberados e responde um por um. */
@Controller('service_orders/public/:token/care')
export class PublicCareController {
  constructor(private readonly service: RecommendationsService) {}

  @Get()
  care(@Param('token') token: string) {
    return this.service.publicCare(token);
  }

  @Post(':recId/answer')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  answer(
    @Param('token') token: string,
    @Param('recId', ParseIntPipe) recId: number,
    @Body() dto: AnswerRecommendationDto,
  ) {
    return this.service.publicAnswer(token, recId, dto.decision);
  }
}
