import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export const STATE_ACTIONS = ['reminded', 'snoozed', 'done', 'open'] as const;
export type StateAction = (typeof STATE_ACTIONS)[number];

export class SetReminderStateDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  rule_id: number;

  /** OS em que o serviço foi feito pela última vez (a que gerou o lembrete). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  service_order_id: number;

  /** `open` desfaz a marcação (volta pra lista de lembrar). */
  @IsIn(STATE_ACTIONS)
  status: StateAction;

  /** Obrigatório para `snoozed`: até quando adiar ('YYYY-MM-DD'). */
  @ValidateIf((o: SetReminderStateDto) => o.status === 'snoozed')
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  snoozed_until?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(300)
  note?: string | null;
}
