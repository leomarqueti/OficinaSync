import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../AuthModule/jwt-auth.guard';
import {
  CreateReminderRuleDto,
  UpdateReminderRuleDto,
} from './dto/reminder-rule.dto';
import { SetReminderStateDto } from './dto/reminder-state.dto';
import { RemindersService } from './reminders.service';

/** Lembretes de serviço (troca de óleo a cada 6 meses...). Só o escritório usa. Nada é enviado ao cliente pelo sistema. */
@Controller()
@UseGuards(JwtAuthGuard)
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  @Get('reminder-rules')
  listRules(@Req() req: any) {
    return this.reminders.listRules(req.user.sub);
  }

  @Post('reminder-rules')
  createRule(@Body() dto: CreateReminderRuleDto, @Req() req: any) {
    return this.reminders.createRule(req.user.sub, dto);
  }

  @Patch('reminder-rules/:id')
  updateRule(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateReminderRuleDto,
    @Req() req: any,
  ) {
    return this.reminders.updateRule(req.user.sub, id, dto);
  }

  @Delete('reminder-rules/:id')
  deleteRule(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.reminders.deleteRule(req.user.sub, id);
  }

  @Get('reminders')
  list(@Req() req: any) {
    return this.reminders.list(req.user.sub);
  }

  @Put('reminders/state')
  setState(@Body() dto: SetReminderStateDto, @Req() req: any) {
    return this.reminders.setState(req.user.sub, dto);
  }
}
