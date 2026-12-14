/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../AuthModule/jwt-auth.guard';
import { ClaimScreenDto } from './dto/claim-screen.dto';
import { YardBoardService } from './yard-board.service';

@Controller('yard-board')
export class YardBoardController {
  constructor(private readonly yardBoard: YardBoardService) {}

  /**
   * O que a TV do pátio mostra. Sem login: autentica pelo token que a TV guardou ao pedir
   * o código (header X-Board-Token), só leitura. Ligada, pede a cada 20 s; esperando o
   * código, a cada 5 s (12/min) — o limite folga pra isso.
   */
  @Get('feed')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  feed(@Headers('x-board-token') token: string | undefined) {
    return this.yardBoard.feed(token);
  }

  /** TV sem token pede um código pra mostrar na tela. Público, com limite baixo. */
  @Post('pairing')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.CREATED)
  startPairing() {
    return this.yardBoard.startPairing();
  }

  /** Escritório digita o código que a TV mostra. Limite baixo contra chute de código. */
  @Post('screens')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.CREATED)
  claimScreen(@Body() dto: ClaimScreenDto, @Req() req: any) {
    return this.yardBoard.claimScreen(req.user.sub, dto);
  }

  @Get('screens')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  listScreens(@Req() req: any) {
    return this.yardBoard.listScreens(req.user.sub);
  }

  @Delete('screens/:id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  revokeScreen(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.yardBoard.revokeScreen(req.user.sub, id);
  }
}
