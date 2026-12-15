import { IsString, MaxLength } from 'class-validator';

export class CancelServiceOrderDto {
  /** Por que cancelou — aparece pra equipe na OS e na lista de canceladas. */
  @IsString()
  @MaxLength(1000)
  reason: string;
}
