/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
  Patch,
} from '@nestjs/common';
import { ServiceOrdersService } from './serviceOrder.service';
import { CreateServiceOrderDto } from './dto/create-serviceOrder-dto';
import { FinishServiceOrderDto } from './dto/finish-serviceOrder-dto';
import { CompleteDataDto } from './dto/complete-data.dto';
import {
  CompleteOpeningDto,
  PreOpenServiceOrderDto,
} from './dto/pre-open-serviceOrder.dto';
import { JwtAuthGuard } from '../AuthModule/jwt-auth.guard';
import { ResponseServiceOrderDto } from './dto/response-serviceOrder-dto';
import { plainToInstance } from 'class-transformer';
import { Status } from './status.enum';
import { CancelServiceOrderDto } from './dto/cancel-serviceOrder.dto';

@Controller('service_orders')
export class ServiceOrdersController {
  constructor(private readonly serviceOrdersService: ServiceOrdersService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() createServiceOrderDto: CreateServiceOrderDto,
    @Req() req: any,
  ): Promise<ResponseServiceOrderDto> {
    const userId = req.user.sub;
    const serviceOrder = await this.serviceOrdersService.create(
      createServiceOrderDto,
      userId,
    );
    return plainToInstance(ResponseServiceOrderDto, serviceOrder);
  }

  /** Escritório anota o carro (placa + cliente + pedido); o mecânico completa pela placa. */
  @Post('pre-open')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async preOpen(@Body() dto: PreOpenServiceOrderDto, @Req() req: any) {
    return this.serviceOrdersService.preOpen(dto, req.user.sub);
  }

  /** OS ainda na oficina com essa placa — pra juntar as partes em vez de abrir outra. */
  @Get('open-by-plate/:plate')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async findOpenByPlate(@Param('plate') plate: string, @Req() req: any) {
    return this.serviceOrdersService.findOpenByPlate(plate, req.user.sub);
  }

  @Get('public/:token')
  @HttpCode(HttpStatus.OK)
  async findByPublicToken(@Param('token') token: string) {
    return this.serviceOrdersService.findByPublicToken(token);
  }

  @Get('/orders')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async findAll(@Req() req: any, @Query('status') status?: string) {
    const userId = req.user.sub;
    const validStatus = Object.values(Status).includes(status as Status)
      ? (status as Status)
      : undefined;

    return this.serviceOrdersService.findAll(userId, validStatus);
  }

  @Get('/by-car/:carId')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async findByCar(
    @Param('carId', ParseIntPipe) carId: number,
    @Req() req: any,
  ) {
    const userId = req.user.sub;
    return this.serviceOrdersService.findByCar(carId, userId);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  findById(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.serviceOrdersService.findById(id, req.user.sub);
  }

  @Patch('/:id/complete-data')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async completeData(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() completeDataDto: CompleteDataDto,
  ) {
    const userId = req.user.sub;

    return this.serviceOrdersService.completeData(id, completeDataDto, userId);
  }

  @Patch('/:id/complete-opening')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async completeOpening(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CompleteOpeningDto,
  ) {
    return this.serviceOrdersService.completeOpening(id, dto, req.user.sub);
  }

  /** Só escritório: cancela a OS que ainda está na oficina (precisa do motivo). */
  @Patch('/:id/cancel')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelServiceOrderDto,
  ) {
    return this.serviceOrdersService.cancel(id, dto.reason, req.user.sub);
  }

  /** Só escritório: reabre a OS finalizada ou cancelada. */
  @Patch('/:id/reopen')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async reopen(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.serviceOrdersService.reopen(id, req.user.sub);
  }

  @Patch('/:id/finish')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async finish(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() finishServiceOrderDto: FinishServiceOrderDto,
  ) {
    const userId = req.user.sub;

    return this.serviceOrdersService.finish(id, finishServiceOrderDto, userId);
  }
}
